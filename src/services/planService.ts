import { db } from '../db/database';
import type {
  FinancialEvent,
  FinancialPlan,
  PlanAccountingNature,
  PlanDirection,
  PlanPayment,
  PlanStatus,
  PlanType,
  ScheduleFrequency,
  ScheduleMethod,
  SchedulePosition,
  Wallet,
} from '../db/types';
import {
  ArchivedEntityError,
  ValidationError,
} from '../db/errors';
import { runInTransaction } from '../db/transaction';
import { validateHistoricalBalance } from '../domain/balanceService';
import {
  type ManualPaymentInput,
  validateManualPayments,
} from '../domain/manualSchedule';
import {
  computeRegenerationStart,
  deferOneInterval,
  distributeAmount,
  generateScheduleDates,
} from '../domain/scheduleService';
import { resolveTransfer } from '../domain/transferMath';
import { validateFeeCategory } from './feeValidation';

/* ---------- Input types ---------- */

export interface CreatePlanInput {
  name: string;
  type: PlanType;
  currencyId: number;
  totalAmountStored: number;
  walletSourceId?: number;
  walletTargetId?: number;
  personId?: number;
  notes?: string;
  startDate?: string;
  endDate?: string;

  scheduleMethod: ScheduleMethod;
  scheduleFrequency?: ScheduleFrequency;
  schedulePosition?: SchedulePosition;
  scheduleCount?: number;
  scheduleStartDate?: string;
  scheduleWeekStart?: number;

  /** 2.14.0 §3.2 — دفعات الخطة اليدوية (إلزامية مع scheduleMethod: 'manual'). */
  initialPayments?: ManualPaymentInput[];
}

export interface UpdatePlanInput {
  name?: string;
  type?: PlanType;
  currencyId?: number;
  totalAmountStored?: number;
  walletSourceId?: number;
  walletTargetId?: number;
  personId?: number;
  notes?: string;
  startDate?: string;
  endDate?: string;

  scheduleMethod?: ScheduleMethod;
  scheduleFrequency?: ScheduleFrequency;
  schedulePosition?: SchedulePosition;
  scheduleCount?: number;
  scheduleStartDate?: string;
  scheduleWeekStart?: number;
}

export interface ExecutePaymentInput {
  planPaymentId: number;
  walletId: number;
  date: string;
  notes?: string;

  direction?: PlanDirection;
  accountingNature?: PlanAccountingNature;
  categoryId?: number;

  amountStored?: number;
  destinationAmountStored?: number;
  rateValue?: number;
  rateScale?: number;
  feeEnabled?: boolean;
  feeStored?: number;
  feeCurrency?: 'source' | 'destination';
  feeCategoryId?: number;
}

/* ---------- Helpers ---------- */

function todayLocalISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function assertNotFuture(date: string): void {
  if (date > todayLocalISO()) {
    throw new ValidationError('التاريخ المستقبلي غير مسموح.');
  }
}

async function loadPlan(id: number): Promise<FinancialPlan> {
  const p = await db.table('financialPlans').get(id);
  if (!p) throw new ValidationError('الخطة غير موجودة.');
  return p;
}

async function loadWallet(id: number): Promise<Wallet> {
  const w = await db.table('wallets').get(id);
  if (!w) throw new ValidationError('المحفظة غير موجودة.');
  return w;
}

async function loadEventsForWallet(
  walletId: number,
): Promise<FinancialEvent[]> {
  const all = await db.table('financialEvents').toArray();
  return all.filter(
    (e) =>
      e.sourceWalletId === walletId ||
      e.destinationWalletId === walletId,
  );
}

async function validateWalletChange(
  walletId: number,
  excludeIds: number[],
  include: FinancialEvent[],
): Promise<void> {
  const wallet = await loadWallet(walletId);
  const exclude = new Set(excludeIds);
  const existing = (await loadEventsForWallet(walletId)).filter(
    (e) => !exclude.has(e.id),
  );
  validateHistoricalBalance(wallet, [...existing, ...include]);
}

async function listPaymentsForPlan(
  planId: number,
): Promise<PlanPayment[]> {
  return db.table('planPayments').where('planId').equals(planId).toArray();
}

async function loadExecutedAmount(
  planId: number,
): Promise<number> {
  const payments = await listPaymentsForPlan(planId);
  let total = 0;
  for (const p of payments) {
    if (p.financialEventId === undefined) continue;
    const ev = await db.table('financialEvents').get(p.financialEventId);
    if (!ev) continue;
    total += await extractPlanAmount(ev, planId);
  }
  return total;
}

async function extractPlanAmount(
  event: FinancialEvent,
  planId: number,
): Promise<number> {
  const plan = await loadPlan(planId);
  const source = event.sourceWalletId
    ? await db.table('wallets').get(event.sourceWalletId)
    : undefined;
  const dest = event.destinationWalletId
    ? await db.table('wallets').get(event.destinationWalletId)
    : undefined;

  if (source && source.currencyId === plan.currencyId) {
    return event.amount;
  }
  if (dest && dest.currencyId === plan.currencyId) {
    return event.destinationAmount ?? event.amount;
  }
  return event.destinationAmount ?? event.amount;
}

async function maybeCompletePlan(
  planId: number,
  now: number,
): Promise<void> {
  const plan = await loadPlan(planId);
  if (plan.status !== 'active') return;

  const paid = await loadExecutedAmount(planId);

  if (plan.type === 'saving') {
    if (paid >= plan.totalAmount) {
      await db.table('financialPlans').update(planId, {
        status: 'completed',
        updatedAt: now,
      });
    }
    return;
  }

  const payments = await listPaymentsForPlan(planId);
  const allExecuted =
    payments.length > 0 &&
    payments.every((p) => p.financialEventId !== undefined);
  if (!allExecuted) return;

  const sumExpected = payments.reduce(
    (acc, p) => acc + p.expectedAmount,
    0,
  );
  if (sumExpected === plan.totalAmount) {
    await db.table('financialPlans').update(planId, {
      status: 'completed',
      updatedAt: now,
    });
  }
}

async function maybeReopenPlan(
  planId: number,
  now: number,
): Promise<void> {
  const plan = await loadPlan(planId);
  if (plan.status !== 'completed') return;

  const payments = await listPaymentsForPlan(planId);
  const allExecuted =
    payments.length > 0 &&
    payments.every((p) => p.financialEventId !== undefined);

  if (plan.type === 'saving') {
    const paid = await loadExecutedAmount(planId);
    if (paid < plan.totalAmount) {
      await db.table('financialPlans').update(planId, {
        status: 'active',
        updatedAt: now,
      });
    }
    return;
  }

  if (!allExecuted) {
    await db.table('financialPlans').update(planId, {
      status: 'active',
      updatedAt: now,
    });
  }
}

/* ---------- Create ---------- */

export async function createPlan(input: CreatePlanInput): Promise<number> {
  if (!input.name.trim()) {
    throw new ValidationError('اسم الخطة مطلوب.');
  }
  // 2.15.0 §3.4 (قرار المالك): الخطة اليدوية قد تبدأ فارغة بإجمالي 0 —
  // فحصر الموجب على التلقائية (واليدوية بدفعات تُحصى في المطابقة أدناه).
  if (input.scheduleMethod !== 'manual' && input.totalAmountStored <= 0) {
    throw new ValidationError('المبلغ الإجمالي يجب أن يكون موجباً.');
  }
  if (
    input.walletSourceId !== undefined &&
    input.walletTargetId !== undefined &&
    input.walletSourceId === input.walletTargetId
  ) {
    throw new ValidationError(
      'محفظة المصدر والهدف يجب أن تكونا مختلفتين.',
    );
  }

  // 2.14.0 §3.2 + تعديل 2.15.0 §3.4: الخطة اليدوية تولد مع دفعاتها
  // إن دخلت — وقد تبدأ فارغة بلا دفعات (قرار المالك: «خطط» تنتقل إلى
  // التنفيذ لاحقاً). وبالدفعات تبقى صرامة المطابقة كما هي.
  let manualPayments: ManualPaymentInput[] = [];
  if (input.scheduleMethod === 'manual') {
    if ((input.initialPayments ?? []).length === 0) {
      if (input.totalAmountStored !== 0) {
        throw new ValidationError(
          'المبلغ الإجمالي لا يطابق مجموع الدفعات.',
        );
      }
    } else {
      const validated = validateManualPayments(input.initialPayments ?? []);
      manualPayments = validated.sorted;
      if (input.totalAmountStored !== validated.total) {
        throw new ValidationError(
          'المبلغ الإجمالي لا يطابق مجموع الدفعات.',
        );
      }
    }
  }

  return runInTransaction(async () => {
    const now = Date.now();

    const planId = (await db.table('financialPlans').add({
      name: input.name.trim(),
      type: input.type,
      totalAmount: input.totalAmountStored,
      currencyId: input.currencyId,
      direction: undefined,
      accountingNature: undefined,
      walletSourceId: input.walletSourceId,
      walletTargetId: input.walletTargetId,
      personId: input.personId,
      status: 'active',
      isArchived: false,
      settlementAmount: undefined,
      settlementNote: undefined,
      statusNote: undefined,
      startDate: input.startDate,
      endDate: input.endDate,
      notes: input.notes,
      scheduleMethod: input.scheduleMethod,
      scheduleFrequency: input.scheduleFrequency,
      schedulePosition: input.schedulePosition,
      scheduleCount: input.scheduleCount,
      scheduleStartDate: input.scheduleStartDate,
      scheduleWeekStart: input.scheduleWeekStart,
      createdAt: now,
      updatedAt: now,
    })) as number;

    if (input.scheduleMethod === 'auto') {
      await generateAutoPayments(planId, now);
    } else if (input.scheduleMethod === 'manual') {
      for (const p of manualPayments) {
        await db.table('planPayments').add({
          planId,
          financialEventId: undefined,
          expectedDate: p.expectedDate,
          expectedAmount: p.expectedAmountStored,
          isDeferred: false,
          notes: undefined,
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    return planId;
  });
}

/* ---------- Auto-generation of payments ---------- */

async function generateAutoPayments(
  planId: number,
  now: number,
): Promise<void> {
  const plan = await loadPlan(planId);

  if (
    plan.scheduleFrequency === undefined ||
    plan.schedulePosition === undefined ||
    plan.scheduleCount === undefined ||
    plan.scheduleStartDate === undefined
  ) {
    throw new ValidationError(
      'إعدادات الجدولة التلقائية ناقصة.',
    );
  }

  const dates = generateScheduleDates({
    frequency: plan.scheduleFrequency,
    position: plan.schedulePosition,
    count: plan.scheduleCount,
    startDate: plan.scheduleStartDate,
    weekStart: plan.scheduleWeekStart,
  });

  const amounts = distributeAmount(plan.totalAmount, dates.length);

  for (let i = 0; i < dates.length; i += 1) {
    await db.table('planPayments').add({
      planId,
      financialEventId: undefined,
      expectedDate: dates[i],
      expectedAmount: amounts[i],
      isDeferred: false,
      notes: undefined,
      createdAt: now,
      updatedAt: now,
    });
  }
}

/* ---------- Update plan ---------- */

export async function updatePlan(
  planId: number,
  patch: UpdatePlanInput,
): Promise<void> {
  return runInTransaction(async () => {
    const plan = await loadPlan(planId);
    const now = Date.now();

    if (plan.isArchived) {
      const descriptive: Partial<FinancialPlan> = { updatedAt: now };
      if (patch.name !== undefined) descriptive.name = patch.name.trim();
      if (patch.notes !== undefined) descriptive.notes = patch.notes;
      await db.table('financialPlans').update(planId, descriptive);
      return;
    }

    const payments = await listPaymentsForPlan(planId);
    const executedCount = payments.filter(
      (p) => p.financialEventId !== undefined,
    ).length;

    const convertingToManual =
      patch.scheduleMethod === 'manual' &&
      patch.scheduleMethod !== plan.scheduleMethod;

    if (
      patch.scheduleMethod !== undefined &&
      patch.scheduleMethod !== plan.scheduleMethod
    ) {
      if (patch.scheduleMethod === 'auto') {
        if (plan.scheduleMethod === 'manual') {
          // للخطة اليدوية رسالتها الصادقة — لا «إعادة جدولة» لها أصلاً.
          throw new ValidationError(
            'الخطة اليدوية لا تتحول إلى جدولة تلقائية.',
          );
        }
        throw new ValidationError(
          'لا يمكن التحويل إلى الجدولة التلقائية مباشرة. استخدم «إعادة الجدولة».',
        );
      }
      // 2.14.0 §3.2: أبواب التحويل نفسها كأبواب إعادة الجدولة.
      if (plan.status === 'frozen') {
        throw new ValidationError('الخطة مجمّدة؛ ألغِ التجميد أولاً.');
      }
      if (plan.status !== 'active') {
        throw new ValidationError(
          'الخطط النشطة فقط يمكن تحويل جدولتها.',
        );
      }
    }

    const newSource =
      patch.walletSourceId !== undefined
        ? patch.walletSourceId
        : plan.walletSourceId;
    const newTarget =
      patch.walletTargetId !== undefined
        ? patch.walletTargetId
        : plan.walletTargetId;
    if (
      newSource !== undefined &&
      newTarget !== undefined &&
      newSource === newTarget
    ) {
      throw new ValidationError(
        'محفظة المصدر والهدف يجب أن تكونا مختلفتين.',
      );
    }

    const planUpdate: Partial<FinancialPlan> = { updatedAt: now };

    if (patch.name !== undefined) planUpdate.name = patch.name.trim();
    if (patch.notes !== undefined) planUpdate.notes = patch.notes;
    if (patch.personId !== undefined) planUpdate.personId = patch.personId;
    if (patch.startDate !== undefined) planUpdate.startDate = patch.startDate;
    if (patch.endDate !== undefined) planUpdate.endDate = patch.endDate;
    if (patch.walletSourceId !== undefined) {
      planUpdate.walletSourceId = patch.walletSourceId;
    }
    if (patch.walletTargetId !== undefined) {
      planUpdate.walletTargetId = patch.walletTargetId;
    }

    if (patch.type !== undefined && patch.type !== plan.type) {
      if (executedCount > 0) {
        throw new ValidationError(
          'لا يمكن تغيير النوع بعد تنفيذ دفعات.',
        );
      }
      planUpdate.type = patch.type;
    }
    if (patch.currencyId !== undefined && patch.currencyId !== plan.currencyId) {
      if (executedCount > 0) {
        throw new ValidationError(
          'لا يمكن تغيير العملة بعد تنفيذ دفعات.',
        );
      }
      planUpdate.currencyId = patch.currencyId;
    }

    if (plan.scheduleMethod === 'auto') {
      if (patch.scheduleFrequency !== undefined) {
        planUpdate.scheduleFrequency = patch.scheduleFrequency;
      }
      if (patch.schedulePosition !== undefined) {
        planUpdate.schedulePosition = patch.schedulePosition;
      }
      if (patch.scheduleStartDate !== undefined) {
        planUpdate.scheduleStartDate = patch.scheduleStartDate;
      }
      if (patch.scheduleWeekStart !== undefined) {
        planUpdate.scheduleWeekStart = patch.scheduleWeekStart;
      }
      if (patch.scheduleCount !== undefined) {
        if (patch.scheduleCount < executedCount) {
          throw new ValidationError(
            'عدد الدفعات الجديد أقل من عدد الدفعات المنفَّذة.',
          );
        }
        planUpdate.scheduleCount = patch.scheduleCount;
      }
    }

    // 2.14.0 §3.2 — تطبيق التحويل auto → manual فعلياً (كانت العلة أنه
    // يجتاز التحقق ثم لا يغيّر شيئاً): الدفعات كلها تبقى كما هي — المنفَّذة
    // بمرجعها المحصور، وغير المنفَّذة تصير قابلة للتحرير والحذف اليدوي —
    // وحقول التوليد التلقائي تُنظَّف، والإجمالي المخزن لا يُمس (تحويل
    // لا يغيّر رقماً — قرار التجميد).
    if (convertingToManual) {
      planUpdate.scheduleMethod = 'manual';
      planUpdate.scheduleFrequency = undefined;
      planUpdate.schedulePosition = undefined;
      planUpdate.scheduleCount = undefined;
      planUpdate.scheduleStartDate = undefined;
      planUpdate.scheduleWeekStart = undefined;
    }

    if (
      patch.totalAmountStored !== undefined &&
      patch.totalAmountStored !== plan.totalAmount
    ) {
      if (plan.scheduleMethod === 'manual' || convertingToManual) {
        // قاعدة المجموع (2.14.0 §3.3): إجمالي الخطة اليدوية مشتق من دفعاتها.
        throw new ValidationError(
          'المبلغ الإجمالي للخطة اليدوية محسوب من دفعاتها؛ عدّل الدفعات.',
        );
      }
      const newTotal = patch.totalAmountStored;
      if (newTotal <= 0) {
        throw new ValidationError('المبلغ الإجمالي يجب أن يكون موجباً.');
      }

      const unexecuted = payments.filter(
        (p) => p.financialEventId === undefined,
      );
      if (unexecuted.length === 0) {
        throw new ValidationError(
          'لا توجد دفعات غير منفَّذة لاستيعاب التغيير.',
        );
      }

      const executedTotal = await loadExecutedAmount(planId);
      const remaining = newTotal - executedTotal;
      if (remaining <= 0) {
        throw new ValidationError(
          'المبلغ الإجمالي الجديد أقل من مجموع الدفعات المنفَّذة.',
        );
      }

      const amounts = distributeAmount(remaining, unexecuted.length);

      const sorted = [...unexecuted].sort((a, b) => {
        const d = a.expectedDate.localeCompare(b.expectedDate);
        if (d !== 0) return d;
        const c = a.createdAt - b.createdAt;
        if (c !== 0) return c;
        return a.id - b.id;
      });

      for (let i = 0; i < sorted.length; i += 1) {
        await db.table('planPayments').update(sorted[i].id, {
          expectedAmount: amounts[i],
          updatedAt: now,
        });
      }
      planUpdate.totalAmount = newTotal;
    }

    await db.table('financialPlans').update(planId, planUpdate);
  });
}

/* ---------- Delete plan ---------- */

export async function deletePlan(planId: number): Promise<void> {
  return runInTransaction(async () => {
    await loadPlan(planId);
    const payments = await listPaymentsForPlan(planId);
    const executed = payments.filter(
      (p) => p.financialEventId !== undefined,
    );
    if (executed.length > 0) {
      throw new ValidationError(
        'لا يمكن حذف خطة لها دفعات منفَّذة. استخدم الأرشفة بدلاً من ذلك.',
      );
    }

    for (const p of payments) {
      await db.table('planPayments').delete(p.id);
    }
    await db.table('financialPlans').delete(planId);
  });
}

/* ---------- Archive / unarchive ---------- */

export async function archivePlan(planId: number): Promise<void> {
  return runInTransaction(async () => {
    const plan = await loadPlan(planId);
    const now = Date.now();

    if (plan.status === 'active') {
      await db.table('financialPlans').update(planId, {
        isArchived: true,
        status: 'frozen',
        updatedAt: now,
      });
    } else {
      await db.table('financialPlans').update(planId, {
        isArchived: true,
        updatedAt: now,
      });
    }
  });
}

export async function unarchivePlan(planId: number): Promise<void> {
  await loadPlan(planId);
  await db.table('financialPlans').update(planId, {
    isArchived: false,
    updatedAt: Date.now(),
  });
}

/* ---------- Freeze / unfreeze ---------- */

export async function freezePlan(
  planId: number,
  statusNote?: string,
): Promise<void> {
  return runInTransaction(async () => {
    const plan = await loadPlan(planId);
    if (plan.status !== 'active') {
      throw new ValidationError(
        'الخطط النشطة فقط يمكن تجميدها.',
      );
    }
    await db.table('financialPlans').update(planId, {
      status: 'frozen',
      statusNote,
      updatedAt: Date.now(),
    });
  });
}

export async function unfreezePlan(
  planId: number,
  mode: 'keep-dates' | 'shift-dates',
): Promise<void> {
  return runInTransaction(async () => {
    const plan = await loadPlan(planId);
    if (plan.status !== 'frozen') {
      throw new ValidationError('الخطة ليست مجمَّدة.');
    }

    const now = Date.now();
    await db.table('financialPlans').update(planId, {
      status: 'active',
      updatedAt: now,
    });

    if (mode === 'keep-dates') return;

    if (
      plan.scheduleFrequency === undefined ||
      plan.schedulePosition === undefined ||
      plan.scheduleStartDate === undefined
    ) {
      return;
    }

    const all = await listPaymentsForPlan(planId);
    const unexecuted = all.filter(
      (p) => p.financialEventId === undefined,
    );
    if (unexecuted.length === 0) return;

    const executed = all.filter(
      (p) => p.financialEventId !== undefined,
    );
    const lastExecutedDate = executed
      .map((p) => p.expectedDate)
      .sort()
      .pop();

    const newStart = computeRegenerationStart(
      plan.scheduleStartDate,
      lastExecutedDate,
      {
        frequency: plan.scheduleFrequency,
        position: plan.schedulePosition,
        weekStart: plan.scheduleWeekStart,
      },
    );

    const dates = generateScheduleDates({
      frequency: plan.scheduleFrequency,
      position: plan.schedulePosition,
      count: unexecuted.length,
      startDate: newStart,
      weekStart: plan.scheduleWeekStart,
    });

    const sorted = [...unexecuted].sort((a, b) => {
      const d = a.expectedDate.localeCompare(b.expectedDate);
      if (d !== 0) return d;
      return a.id - b.id;
    });

    for (let i = 0; i < sorted.length; i += 1) {
      await db.table('planPayments').update(sorted[i].id, {
        expectedDate: dates[i],
        updatedAt: now,
      });
    }
  });
}

/* ---------- Execute payment ---------- */

export async function executePlanPayment(
  input: ExecutePaymentInput,
): Promise<number> {
  assertNotFuture(input.date);

  return runInTransaction(async () => {
    const payment = await db
      .table('planPayments')
      .get(input.planPaymentId);
    if (!payment) {
      throw new ValidationError('الدفعة غير موجودة.');
    }
    if (payment.financialEventId !== undefined) {
      throw new ValidationError('الدفعة منفَّذة.');
    }

    const plan = await loadPlan(payment.planId);
    if (plan.isArchived) {
      throw new ArchivedEntityError(
        'لا يمكن تنفيذ دفعة في خطة مؤرشفة.',
      );
    }
    if (plan.status !== 'active') {
      throw new ValidationError(
        'الخطة غير نشطة. لا يمكن تنفيذ دفعة.',
      );
    }

    const wallet = await loadWallet(input.walletId);
    if (wallet.isArchived) {
      throw new ArchivedEntityError('المحفظة مؤرشفة.');
    }

    const now = Date.now();
    const expected = payment.expectedAmount;
    const planCurrencyId = plan.currencyId;

    if (
      plan.walletSourceId !== undefined &&
      plan.walletTargetId !== undefined
    ) {
      if (
        wallet.id !== plan.walletSourceId &&
        wallet.id !== plan.walletTargetId
      ) {
        throw new ValidationError(
          'المحفظة لا تنتمي إلى الخطة.',
        );
      }
      const sourceWallet = await loadWallet(plan.walletSourceId);
      const destWallet = await loadWallet(plan.walletTargetId);

      // ج1 (المواصفة 01 §510): عند التنفيذ بمحفظتين، إن اختلفت
      // عملة الخطة عن عملتي المحفظتين معاً يُرفض التنفيذ.
      if (
        sourceWallet.currencyId !== planCurrencyId &&
        destWallet.currencyId !== planCurrencyId
      ) {
        throw new ValidationError(
          'عملة الخطة تختلف عن عملتي المحفظتين؛ يُرفض التنفيذ بمحفظتين.',
        );
      }

      const sameCurrency =
        sourceWallet.currencyId === destWallet.currencyId;

      const resolved = resolveTransfer({
        sameCurrency,
        feeEnabled: input.feeEnabled ?? false,
        amountStored: input.amountStored,
        destinationAmountStored: input.destinationAmountStored,
        feeStored: input.feeStored,
        feeCurrency: input.feeCurrency,
        rateValue: input.rateValue,
        rateScale: input.rateScale,
      });

      const willHaveFee =
        resolved.feeEnabled && resolved.feeInSourceStored > 0;

      // ج2 (المواصفة 01 §356 و§11.2): تصنيف الرسوم إلزامي وموجود
      // وغير مؤرشف ومن نوع مصروف/مشترك عند وجود رسوم.
      await validateFeeCategory(input.feeCategoryId, willHaveFee);

      const simulated: FinancialEvent = {
        id: Number.MAX_SAFE_INTEGER,
        type: 'TRANSFER',
        sourceWalletId: plan.walletSourceId,
        destinationWalletId: plan.walletTargetId,
        amount: resolved.amountStored,
        destinationAmount: resolved.destinationAmountStored,
        exchangeRateValue: sameCurrency ? undefined : resolved.rateValue,
        exchangeRateScale: sameCurrency ? undefined : resolved.rateScale,
        date: input.date,
        categoryId: undefined,
        notes: input.notes,
        relatedEventId: undefined,
        debtId: undefined,
        eventGroupId: undefined,
        debtType: undefined,
        adjustmentDirection: undefined,
        adjustmentNote: undefined,
        initialBalanceMarker: undefined,
        createdAt: now,
        updatedAt: now,
      };

      await validateWalletChange(
        plan.walletSourceId,
        [],
        [simulated],
      );
      await validateWalletChange(
        plan.walletTargetId,
        [],
        [simulated],
      );

      const { id: _ignore, ...toInsert } = simulated;
      void _ignore;

      const transferId = (await db
        .table('financialEvents')
        .add(toInsert)) as number;

      if (willHaveFee) {
        await db.table('financialEvents').add({
          type: 'TRANSFER_FEE',
          sourceWalletId: plan.walletSourceId,
          amount: resolved.feeInSourceStored,
          date: input.date,
          categoryId: input.feeCategoryId,
          eventGroupId: transferId,
          createdAt: now,
          updatedAt: now,
        });
      }

      await db.table('financialEvents').update(transferId, {
        eventGroupId: transferId,
      });

      await db.table('planPayments').update(payment.id, {
        financialEventId: transferId,
        updatedAt: now,
      });

      await db.table('financialPlans').update(plan.id, {
        direction: 'pay',
        accountingNature: 'transfer',
        updatedAt: now,
      });

      await maybeCompletePlan(plan.id, now);
      return transferId;
    }

    if (
      plan.walletSourceId === undefined &&
      plan.walletTargetId === undefined
    ) {
      await db.table('financialPlans').update(plan.id, {
        walletSourceId: input.walletId,
        updatedAt: now,
      });
      plan.walletSourceId = input.walletId;
    }

    const planWalletId = plan.walletSourceId ?? plan.walletTargetId!;

    if (input.walletId !== planWalletId) {
      throw new ValidationError(
        'المحفظة لا تُطابق محفظة الخطة.',
      );
    }

    const planWallet = await loadWallet(planWalletId);
    if (planWallet.isArchived) {
      throw new ArchivedEntityError('محفظة الخطة مؤرشفة.');
    }

    if (input.direction === undefined) {
      throw new ValidationError('يجب تحديد الاتجاه.');
    }
    if (input.accountingNature === undefined) {
      throw new ValidationError('يجب تحديد الطبيعة المحاسبية.');
    }

    const sameCurrency = planWallet.currencyId === planCurrencyId;

    let amountInWallet: number;
    let destAmount: number | undefined;
    let rateValue: number | undefined;
    let rateScale: number | undefined;

    if (sameCurrency) {
      amountInWallet = expected;
      destAmount = expected;
    } else {
      const resolved = resolveTransfer({
        sameCurrency: false,
        feeEnabled: input.feeEnabled ?? false,
        amountStored: input.amountStored,
        destinationAmountStored: input.destinationAmountStored,
        feeStored: input.feeStored,
        feeCurrency: input.feeCurrency,
        rateValue: input.rateValue,
        rateScale: input.rateScale,
      });
      amountInWallet = resolved.amountStored;
      destAmount = resolved.destinationAmountStored;
      rateValue = resolved.rateValue;
      rateScale = resolved.rateScale;
    }

    const nature = input.accountingNature;

    let eventType: 'INCOME' | 'EXPENSE' | 'TRANSFER';

    if (nature === 'expense') {
      eventType = 'EXPENSE';
    } else if (nature === 'income') {
      eventType = 'INCOME';
    } else if (nature === 'transfer') {
      eventType = 'TRANSFER';
    } else {
      throw new ValidationError(
        `الطبيعة المحاسبية غير مدعومة: ${nature as string}`,
      );
    }

    const simulated: FinancialEvent = {
      id: Number.MAX_SAFE_INTEGER,
      type: eventType,
      sourceWalletId: input.walletId,
      amount: amountInWallet,
      destinationAmount: destAmount,
      exchangeRateValue: sameCurrency ? undefined : rateValue,
      exchangeRateScale: sameCurrency ? undefined : rateScale,
      date: input.date,
      categoryId: input.categoryId,
      notes: input.notes,
      relatedEventId: undefined,
      debtId: undefined,
      eventGroupId: undefined,
      debtType: undefined,
      adjustmentDirection: undefined,
      adjustmentNote: undefined,
      initialBalanceMarker: undefined,
      createdAt: now,
      updatedAt: now,
    };

    await validateWalletChange(input.walletId, [], [simulated]);

    const { id: _ignore, ...toInsert } = simulated;
    void _ignore;

    const eventId = (await db
      .table('financialEvents')
      .add(toInsert)) as number;

    await db.table('planPayments').update(payment.id, {
      financialEventId: eventId,
      updatedAt: now,
    });

    await db.table('financialPlans').update(plan.id, {
      direction: input.direction,
      accountingNature: nature,
      updatedAt: now,
    });

    await maybeCompletePlan(plan.id, now);
    return eventId;
  });
}

/* ---------- Pay remaining & complete (ب7 — «سداد المتبقي وإتمام الخطة») ---------- */

/**
 * سداد المتبقي وإتمام الخطة: تنفيذ كل الدفعات المتبقية (غير المنفَّذة)
 * بمبالغها المتوقعة من محفظة الخطة في معاملة ذرية واحدة، فيصبح الاكتمال
 * تلقائياً عبر maybeCompletePlan. شرط الاستخدام (قرار صاحب المشروع):
 * تنفيذ بعض الدفعات أولاً («بعد تنفيذ مجموعة من الدفعات لا يوجد خيار
 * المتبقي لانتهاء الخطة»)، وخطة نشطة غير مؤرشفة، وعملة موحدة مع عملة الخطة.
 */
export async function payPlanRemaining(
  planId: number,
): Promise<{ executedCount: number }> {
  const date = todayLocalISO();

  return runInTransaction(async () => {
    const plan = await loadPlan(planId);
    if (plan.isArchived) {
      throw new ArchivedEntityError('الخطة مؤرشفة.');
    }
    if (plan.status !== 'active') {
      throw new ValidationError(
        'الخطة غير نشطة، لا يمكن سداد المتبقي.',
      );
    }

    const payments = await listPaymentsForPlan(planId);
    const hasExecuted = payments.some(
      (p) => p.financialEventId !== undefined,
    );
    if (!hasExecuted) {
      throw new ValidationError(
        'سداد المتبقي متاح بعد تنفيذ بعض الدفعات.',
      );
    }

    const pending = payments
      .filter((p) => p.financialEventId === undefined)
      .sort((a, b) => {
        const d = a.expectedDate.localeCompare(b.expectedDate);
        if (d !== 0) return d;
        return a.id - b.id;
      });
    if (pending.length === 0) {
      throw new ValidationError('لا توجد دفعات متبقية.');
    }

    // عملة موحدة: عملة الخطة بمحفظة الخطة، ولمحفظتي الخطة (إن وُجدتا).
    const walletId = plan.walletSourceId ?? plan.walletTargetId;
    if (walletId === undefined) {
      throw new ValidationError('لا توجد محفظة مرتبطة بالخطة.');
    }
    const wallet = await loadWallet(walletId);
    if (wallet.currencyId !== plan.currencyId) {
      throw new ValidationError(
        'سداد المتبقي يتطلب محفظة بعملة الخطة.',
      );
    }

    const twoWallets =
      plan.walletSourceId !== undefined &&
      plan.walletTargetId !== undefined;
    if (twoWallets) {
      const src = await loadWallet(plan.walletSourceId!);
      const dst = await loadWallet(plan.walletTargetId!);
      if (
        src.currencyId !== plan.currencyId ||
        dst.currencyId !== plan.currencyId
      ) {
        throw new ValidationError(
          'سداد المتبقي متاح فقط للخطط ذات العملة الموحدة.',
        );
      }
    }

    for (const payment of pending) {
      await executePlanPayment({
        planPaymentId: payment.id,
        walletId,
        date,
        amountStored: payment.expectedAmount,
        destinationAmountStored: payment.expectedAmount,
        direction: plan.direction ?? 'pay',
        accountingNature: twoWallets
          ? 'transfer'
          : plan.accountingNature ?? 'expense',
      });
    }

    return { executedCount: pending.length };
  });
}

/* ---------- Delete executed payment (from plan screen) ---------- */

export async function deleteExecutedPayment(
  paymentId: number,
): Promise<void> {
  return runInTransaction(async () => {
    const payment = await db.table('planPayments').get(paymentId);
    if (!payment) {
      throw new ValidationError('الدفعة غير موجودة.');
    }
    if (payment.financialEventId === undefined) {
      throw new ValidationError('الدفعة غير منفَّذة.');
    }

    const plan = await loadPlan(payment.planId);
    if (plan.isArchived) {
      throw new ArchivedEntityError(
        'لا يمكن تعديل دفعة في خطة مؤرشفة.',
      );
    }

    const eventId = payment.financialEventId;
    const event = await db.table('financialEvents').get(eventId);
    const now = Date.now();

    const groupEvents = await db
      .table('financialEvents')
      .where('eventGroupId')
      .equals(eventId)
      .toArray();
    const feeIds = groupEvents
      .filter((e) => e.type === 'TRANSFER_FEE')
      .map((e) => e.id);

    if (event) {
      const exclude = [eventId, ...feeIds];
      await validateWalletChange(
        event.sourceWalletId,
        exclude,
        [],
      );
      if (event.destinationWalletId !== undefined) {
        await validateWalletChange(
          event.destinationWalletId,
          exclude,
          [],
        );
      }
    }

    await db.table('planPayments').update(paymentId, {
      financialEventId: undefined,
      updatedAt: now,
    });

    for (const fid of feeIds) {
      await db.table('financialEvents').delete(fid);
    }
    await db.table('financialEvents').delete(eventId);

    await maybeReopenPlan(payment.planId, now);
  });
}

/* ---------- Unlink deleted events from plans ---------- */

/**
 * فصل الحركات المحذوفة عن دفعات الخطط (المواصفة 01 §9.9 و§12.2 و03 §3.9).
 * القواعد:
 *   - إن كانت أي دفعة مرتبطة (بأحد المعرّفات المعطاة) تبعاً لخطة مؤرشفة:
 *     رفضٌ بل ArchivedEntityError — يجب إلغاء الأرشفة أولاً.
 *   - وإلا: تُفرَّغ إشارة الحركة من الدفعات المرتبطة (financialEventId
 *     يعود undefined)، ثم تُفحص كل خطة مصابة لإعادة فتحها إن كانت
 *     «مكيملة» لم تصبح منفَّذاً كاملاً بعد (maybeReopenPlan).
 *
 * تُستدعى داخل معاملة rw قائمة (من حذف حركة، ومن حذف التحويل).
 */
export async function reconcilePlanLinksForDeletedEvents(
  eventIds: number[],
): Promise<void> {
  const unique = [...new Set(eventIds)].filter((id) => Number.isFinite(id));
  if (unique.length === 0) return;

  const byPlan = new Map<number, PlanPayment[]>();
  for (const eventId of unique) {
    const payments = await db
      .table('planPayments')
      .where('financialEventId')
      .equals(eventId)
      .toArray();
    for (const p of payments) {
      const list = byPlan.get(p.planId) ?? [];
      list.push(p);
      byPlan.set(p.planId, list);
    }
  }
  if (byPlan.size === 0) return;

  const now = Date.now();
  for (const [planId, payments] of byPlan) {
    const plan = await db.table('financialPlans').get(planId);
    if (plan?.isArchived) {
      throw new ArchivedEntityError(
        'الخطة مؤرشفة؛ ألغِ الأرشفة أولاً.',
      );
    }
    for (const p of payments) {
      await db.table('planPayments').update(p.id, {
        financialEventId: undefined,
        updatedAt: now,
      });
    }
    await maybeReopenPlan(planId, now);
  }
}

/* ---------- Defer / undefer ---------- */

export async function deferPayment(paymentId: number): Promise<void> {
  return runInTransaction(async () => {
    const payment = await db.table('planPayments').get(paymentId);
    if (!payment) {
      throw new ValidationError('الدفعة غير موجودة.');
    }
    if (payment.financialEventId !== undefined) {
      throw new ValidationError('الدفعة منفَّذة.');
    }
    if (payment.isDeferred) {
      throw new ValidationError('الدفعة مؤجَّلة.');
    }
    const plan = await loadPlan(payment.planId);
    if (plan.isArchived) {
      throw new ArchivedEntityError(
        'لا يمكن تأجيل دفعة في خطة مؤرشفة.',
      );
    }
    // ج6 (01 §594-596): الخطة المجمّدة تقفل التفاعل مع دفعاتها
    // غير المنفَّذة إلى أن يُلغى التجميد.
    if (plan.status === 'frozen') {
      throw new ValidationError('الخطة مجمّدة؛ ألغِ التجميد أولاً.');
    }

    const all = await listPaymentsForPlan(payment.planId);
    const candidates = all.filter(
      (p) => p.id !== paymentId && p.financialEventId === undefined,
    );

    let referenceDate = payment.expectedDate;
    if (candidates.length > 0) {
      const sorted = [...candidates].sort((a, b) => {
        const d = a.expectedDate.localeCompare(b.expectedDate);
        if (d !== 0) return d;
        const c = a.createdAt - b.createdAt;
        if (c !== 0) return c;
        return a.id - b.id;
      });
      referenceDate = sorted[sorted.length - 1].expectedDate;
    }

    const nextDate = deferOneInterval(
      referenceDate,
      plan.scheduleFrequency,
    );

    await db.table('planPayments').update(paymentId, {
      expectedDate: nextDate,
      isDeferred: true,
      updatedAt: Date.now(),
    });
  });
}

export async function undeferPayment(
  paymentId: number,
  newDate: string,
): Promise<void> {
  return runInTransaction(async () => {
    const payment = await db.table('planPayments').get(paymentId);
    if (!payment) {
      throw new ValidationError('الدفعة غير موجودة.');
    }
    if (!payment.isDeferred) {
      throw new ValidationError('الدفعة ليست مؤجَّلة.');
    }
    const plan = await loadPlan(payment.planId);
    if (plan.isArchived) {
      throw new ArchivedEntityError(
        'لا يمكن تعديل دفعة في خطة مؤرشفة.',
      );
    }
    // ج6 (01 §594-596): لا تفاعل مع دفعات خطة مجمّدة.
    if (plan.status === 'frozen') {
      throw new ValidationError('الخطة مجمّدة؛ ألغِ التجميد أولاً.');
    }

    await db.table('planPayments').update(paymentId, {
      expectedDate: newDate,
      isDeferred: false,
      updatedAt: Date.now(),
    });
  });
}

/* ---------- Regenerate ---------- */

export async function regenerateAutoPayments(
  planId: number,
): Promise<void> {
  return runInTransaction(async () => {
    const plan = await loadPlan(planId);
    if (plan.isArchived) {
      throw new ArchivedEntityError(
        'لا يمكن إعادة جدولة خطة مؤرشفة.',
      );
    }
    // ج6 (01 §596): إعادة الجدولة تفاعل محظور مع خطة مجمّدة.
    if (plan.status === 'frozen') {
      throw new ValidationError('الخطة مجمّدة؛ ألغِ التجميد أولاً.');
    }
    if (plan.scheduleMethod !== 'auto') {
      throw new ValidationError('الخطة ليست مجدولة تلقائياً.');
    }
    if (
      plan.scheduleFrequency === undefined ||
      plan.schedulePosition === undefined ||
      plan.scheduleCount === undefined ||
      plan.scheduleStartDate === undefined
    ) {
      throw new ValidationError(
        'إعدادات الجدولة التلقائية ناقصة.',
      );
    }

    const all = await listPaymentsForPlan(planId);
    const executed = all.filter(
      (p) => p.financialEventId !== undefined,
    );
    const executedCount = executed.length;

    const newCount = plan.scheduleCount - executedCount;
    const executedTotal = await loadExecutedAmount(planId);
    const remaining = plan.totalAmount - executedTotal;

    if (remaining <= 0) {
      await maybeCompletePlan(planId, Date.now());
      return;
    }

    if (newCount <= 0) {
      throw new ValidationError(
        'لا يمكن توليد دفعات جديدة مع بقاء مبلغ متبقٍّ موجب.',
      );
    }

    const unexecuted = all.filter(
      (p) => p.financialEventId === undefined,
    );
    for (const p of unexecuted) {
      await db.table('planPayments').delete(p.id);
    }

    const lastExecutedDate = executed
      .map((p) => p.expectedDate)
      .sort()
      .pop();

    const newStart = computeRegenerationStart(
      plan.scheduleStartDate,
      lastExecutedDate,
      {
        frequency: plan.scheduleFrequency,
        position: plan.schedulePosition,
        weekStart: plan.scheduleWeekStart,
      },
    );

    const dates = generateScheduleDates({
      frequency: plan.scheduleFrequency,
      position: plan.schedulePosition,
      count: newCount,
      startDate: newStart,
      weekStart: plan.scheduleWeekStart,
    });

    const amounts = distributeAmount(remaining, newCount);

    const now = Date.now();
    for (let i = 0; i < dates.length; i += 1) {
      await db.table('planPayments').add({
        planId,
        financialEventId: undefined,
        expectedDate: dates[i],
        expectedAmount: amounts[i],
        isDeferred: false,
        notes: undefined,
        createdAt: now,
        updatedAt: now,
      });
    }

    await maybeCompletePlan(planId, now);
  });
}

/* ---------- Update payment (unexecuted only) ---------- */

export async function updatePlanPayment(
  paymentId: number,
  patch: {
    expectedDate?: string;
    expectedAmount?: number;
    notes?: string;
  },
): Promise<void> {
  return runInTransaction(async () => {
    const payment = await db.table('planPayments').get(paymentId);
    if (!payment) {
      throw new ValidationError('الدفعة غير موجودة.');
    }
    const plan = await loadPlan(payment.planId);
    if (plan.isArchived) {
      throw new ArchivedEntityError(
        'لا يمكن تعديل دفعة في خطة مؤرشفة.',
      );
    }
    // ج6 (01 §596): تعديل دفعة غير منفَّذة محظور مع خطة مجمّدة.
    if (plan.status === 'frozen') {
      throw new ValidationError('الخطة مجمّدة؛ ألغِ التجميد أولاً.');
    }
    if (payment.financialEventId !== undefined) {
      throw new ValidationError(
        'الدفعات المنفَّذة تُعدَّل من شاشة الخطة.',
      );
    }
    if (
      patch.expectedAmount !== undefined &&
      patch.expectedAmount <= 0
    ) {
      throw new ValidationError('المبلغ يجب أن يكون موجباً.');
    }

    const update: Partial<PlanPayment> = { updatedAt: Date.now() };
    if (patch.expectedDate !== undefined) update.expectedDate = patch.expectedDate;
    if (patch.expectedAmount !== undefined) update.expectedAmount = patch.expectedAmount;
    if (patch.notes !== undefined) update.notes = patch.notes;

    await db.table('planPayments').update(paymentId, update);

    // 2.14.0 §3.3 — قاعدة المجموع في الخطة اليدوية: تعديل مبلغ دفعة
    // غير منفَّذة يعيد اشتقاق الإجمالي من الدفعات.
    if (
      plan.scheduleMethod === 'manual' &&
      patch.expectedAmount !== undefined &&
      patch.expectedAmount !== payment.expectedAmount
    ) {
      await recomputeManualTotal(payment.planId, Date.now());
    }
  });
}

/* ---------- Manual schedule management (2.14.0 §3.3) ---------- */

/**
 * اشتقاق إجمالي الخطة اليدوية من مجموع دفعاتها (لا مصدر رقم ثانٍ)،
 * بحارس يمنع النزول تحت أو يساوي المنفَّذ فعلياً (من events) —
 * حارس تعديل الإجمالي القائم نفسه.
 */
async function recomputeManualTotal(
  planId: number,
  now: number,
): Promise<void> {
  const payments = await listPaymentsForPlan(planId);
  const newTotal = payments.reduce(
    (acc, p) => acc + p.expectedAmount,
    0,
  );
  const executedTotal = await loadExecutedAmount(planId);
  // 2.15.0 §3.4 — قرار المالك: بلا منفَّذ فعلي، العودة إلى الفارغة
  // بقانونية (الإجمالي 0)؛ وبمنفَّذ يبقى المنع كما هو.
  if (executedTotal > 0 && newTotal <= executedTotal) {
    throw new ValidationError(
      'المبلغ الإجمالي الجديد أقل من مجموع الدفعات المنفَّذة.',
    );
  }
  await db.table('financialPlans').update(planId, {
    totalAmount: newTotal,
    updatedAt: now,
  });
}

/** أبواب الخطة المشتركة لعمليات الجدولة اليدوية (رسائل الأخطاء القائمة). */
async function assertManualScheduleOpen(plan: FinancialPlan): Promise<void> {
  if (plan.isArchived) {
    throw new ArchivedEntityError('لا يمكن تعديل دفعة في خطة مؤرشفة.');
  }
  if (plan.status === 'frozen') {
    throw new ValidationError('الخطة مجمّدة؛ ألغِ التجميد أولاً.');
  }
}

export async function addPlanPayment(
  planId: number,
  input: { expectedDate: string; expectedAmountStored: number },
): Promise<void> {
  return runInTransaction(async () => {
    const plan = await loadPlan(planId);
    await assertManualScheduleOpen(plan);
    if (plan.scheduleMethod !== 'manual') {
      throw new ValidationError(
        'الإضافة اليدوية للدفعات متاحة للخطط اليدوية فقط؛ استخدم «إعادة الجدولة».',
      );
    }

    const { sorted } = validateManualPayments([
      {
        expectedDate: input.expectedDate,
        expectedAmountStored: input.expectedAmountStored,
      },
    ]);

    const now = Date.now();
    await db.table('planPayments').add({
      planId,
      financialEventId: undefined,
      expectedDate: sorted[0].expectedDate,
      expectedAmount: sorted[0].expectedAmountStored,
      isDeferred: false,
      notes: undefined,
      createdAt: now,
      updatedAt: now,
    });

    await recomputeManualTotal(planId, now);
  });
}

export async function deletePlanPayment(
  paymentId: number,
): Promise<void> {
  return runInTransaction(async () => {
    const payment = await db.table('planPayments').get(paymentId);
    if (!payment) {
      throw new ValidationError('الدفعة غير موجودة.');
    }
    if (payment.financialEventId !== undefined) {
      throw new ValidationError(
        'الدفعات المنفَّذة تُحذف من شاشة الخطة.',
      );
    }

    const plan = await loadPlan(payment.planId);
    await assertManualScheduleOpen(plan);
    if (plan.scheduleMethod !== 'manual') {
      throw new ValidationError(
        'الحذف اليدوي للدفعات متاح للخطط اليدوية فقط؛ استخدم «إعادة الجدولة».',
      );
    }

    await db.table('planPayments').delete(paymentId);
    await recomputeManualTotal(payment.planId, Date.now());
  });
}

/* ---------- Settlement / Closure ---------- */

export async function settlePlan(
  planId: number,
  settlementAmount: number,
  settlementNote?: string,
): Promise<void> {
  return runInTransaction(async () => {
    const plan = await loadPlan(planId);
    if (plan.isArchived) {
      throw new ArchivedEntityError(
        'لا يمكن تسوية خطة مؤرشفة.',
      );
    }
    if (plan.status !== 'active') {
      throw new ValidationError(
        'الخطط النشطة فقط يمكن تسويتها.',
      );
    }
    if (settlementAmount === 0) {
      throw new ValidationError(
        'مبلغ التسوية يجب أن يكون غير صفر.',
      );
    }

    await db.table('financialPlans').update(planId, {
      status: 'completed',
      settlementAmount,
      settlementNote,
      updatedAt: Date.now(),
    });
  });
}

export async function closePlan(planId: number): Promise<void> {
  return runInTransaction(async () => {
    const plan = await loadPlan(planId);
    if (plan.isArchived) {
      throw new ArchivedEntityError(
        'لا يمكن إغلاق خطة مؤرشفة.',
      );
    }
    if (plan.status !== 'active') {
      throw new ValidationError(
        'الخطط النشطة فقط يمكن إغلاقها.',
      );
    }

    await db.table('financialPlans').update(planId, {
      status: 'completed',
      updatedAt: Date.now(),
    });
  });
}

export async function cancelSettlement(planId: number): Promise<void> {
  return runInTransaction(async () => {
    const plan = await loadPlan(planId);
    if (plan.status !== 'completed' || plan.settlementAmount === undefined) {
      throw new ValidationError(
        'الخطة ليست مسوَّاة.',
      );
    }

    await db.table('financialPlans').update(planId, {
      status: 'active',
      settlementAmount: undefined,
      settlementNote: undefined,
      updatedAt: Date.now(),
    });
  });
}

export async function cancelClosure(planId: number): Promise<void> {
  return runInTransaction(async () => {
    const plan = await loadPlan(planId);
    if (plan.status !== 'completed') {
      throw new ValidationError('الخطة ليست مغلقة.');
    }
    if (plan.settlementAmount !== undefined) {
      throw new ValidationError(
        'الخطة مسوَّاة. استخدم «إلغاء التسوية» بدلاً من ذلك.',
      );
    }

    await db.table('financialPlans').update(planId, {
      status: 'active',
      updatedAt: Date.now(),
    });
  });
}

/* ---------- Queries ---------- */

export async function getPlan(id: number): Promise<FinancialPlan | undefined> {
  return db.table('financialPlans').get(id);
}

export async function listPlans(): Promise<FinancialPlan[]> {
  return db.table('financialPlans').toArray();
}

export async function listActivePlans(): Promise<FinancialPlan[]> {
  return db.table('financialPlans').filter((p) => !p.isArchived).toArray();
}

export async function listPlanPayments(
  planId: number,
): Promise<PlanPayment[]> {
  return listPaymentsForPlan(planId);
}

/* ---------- Exported enum-ish helpers ---------- */

export type { PlanStatus };