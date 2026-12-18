import { db } from '../db/database';
import { ValidationError } from '../db/errors';
import { runInTransaction } from '../db/transaction';
import type {
  Category,
  RecurringTransaction,
  Wallet,
} from '../db/types';
import { generateScheduleDates } from '../domain/scheduleService';
import { createStandardEvent } from './eventService';

/* ---------- القواعد المتكررة — مواصفة 2.17.0 §5.1 ---------- */

export interface RecurringInput {
  name: string;
  type: RecurringTransaction['type'];
  amount: number;
  currencyId: number;
  walletSourceId: number;
  categoryId: number;
  frequency: RecurringTransaction['frequency'];
  position: RecurringTransaction['position'];
  /** YYYY-MM-DD */
  startDate: string;
  /** للأسبوعي حصراً في [0, 6]. */
  weekStart?: number;
  notes?: string;
}

const NAME_MAX = 40;
/** حارس دوران دفاعي: إن لم يتقدم «التالي» فالبيانات مرضية لا قابلة للتكرار اللانهائي. */
const MATERIALIZE_MAX_OCCURRENCES = 5000;

function assertISODate(s: string, message: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    throw new ValidationError(message);
  }
}

/** أول استحقاق on/after من المولد القائم — لا مصدر تواريخ ثانٍ. */
function firstOccurrenceOnOrAfter(
  input: Pick<
    RecurringInput,
    'frequency' | 'position' | 'weekStart'
  >,
  startDate: string,
): string {
  return generateScheduleDates({
    frequency: input.frequency,
    position: input.position,
    count: 1,
    startDate,
    weekStart: input.weekStart,
  })[0];
}

async function validateRecurringInput(
  input: RecurringInput,
): Promise<RecurringInput> {
  const name = input.name.trim();
  if (name === '' || name.length > NAME_MAX) {
    throw new ValidationError('اسم التكرار مطلوب (حتى 40 حرفاً).');
  }
  if (!Number.isInteger(input.amount) || input.amount <= 0) {
    throw new ValidationError('المبلغ يجب أن يكون موجباً.');
  }

  const wallet = (await db.table('wallets').get(input.walletSourceId)) as
    | Wallet
    | undefined;
  if (!wallet || wallet.isArchived) {
    throw new ValidationError('المحفظة غير صالحة.');
  }
  if (wallet.currencyId !== input.currencyId) {
    throw new ValidationError(
      'عملة التكرار يجب أن تطابق عملة المحفظة.',
    );
  }

  const category = (await db.table('categories').get(
    input.categoryId,
  )) as Category | undefined;
  if (!category || category.isArchived) {
    throw new ValidationError('التصنيف غير صالح.');
  }
  if (category.type !== input.type) {
    throw new ValidationError(
      'التصنيف يجب أن يطابق نوع الحركة (إيراد أو مصروف).',
    );
  }

  if (
    input.frequency !== 'daily' &&
    input.frequency !== 'weekly' &&
    input.frequency !== 'semi_monthly' &&
    input.frequency !== 'monthly' &&
    input.frequency !== 'quarterly'
  ) {
    throw new ValidationError('قيم التكرار غير صالحة.');
  }
  if (input.position !== 'first' && input.position !== 'last') {
    throw new ValidationError('قيم التكرار غير صالحة.');
  }

  if (input.weekStart !== undefined) {
    if (
      input.frequency !== 'weekly' ||
      !Number.isInteger(input.weekStart) ||
      input.weekStart < 0 ||
      input.weekStart > 6
    ) {
      throw new ValidationError('أول يوم من الأسبوع غير صالح.');
    }
  }

  assertISODate(input.startDate, 'تاريخ البدء غير صالح.');

  return { ...input, name };
}

export async function createRecurringTransaction(
  input: RecurringInput,
): Promise<number> {
  const validated = await validateRecurringInput(input);

  return runInTransaction(async () => {
    const now = Date.now();
    const nextDate = firstOccurrenceOnOrAfter(
      validated,
      validated.startDate,
    );
    const id = (await db.table('recurringTransactions').add({
      name: validated.name,
      type: validated.type,
      amount: validated.amount,
      currencyId: validated.currencyId,
      walletSourceId: validated.walletSourceId,
      categoryId: validated.categoryId,
      frequency: validated.frequency,
      position: validated.position,
      startDate: validated.startDate,
      weekStart: validated.weekStart,
      nextDate,
      isActive: true,
      notes: validated.notes,
      createdAt: now,
      updatedAt: now,
    })) as number;
    return id;
  });
}

export async function updateRecurringTransaction(
  id: number,
  input: RecurringInput,
): Promise<void> {
  const validated = await validateRecurringInput(input);

  return runInTransaction(async () => {
    const existing = (await db
      .table('recurringTransactions')
      .get(id)) as RecurringTransaction | undefined;
    if (!existing) {
      throw new ValidationError('التكرار غير موجود.');
    }

    const now = Date.now();
    // تغيّرت الجدولة؟ «التالي» يُحسب من جديد من تاريخ البدء الجديد —
    // والمنشأ سابقاً لا يُمس.
    const scheduleChanged =
      existing.frequency !== validated.frequency ||
      existing.position !== validated.position ||
      existing.startDate !== validated.startDate ||
      existing.weekStart !== validated.weekStart;
    const nextDate = scheduleChanged
      ? firstOccurrenceOnOrAfter(validated, validated.startDate)
      : existing.nextDate;

    await db.table('recurringTransactions').update(id, {
      name: validated.name,
      type: validated.type,
      amount: validated.amount,
      currencyId: validated.currencyId,
      walletSourceId: validated.walletSourceId,
      categoryId: validated.categoryId,
      frequency: validated.frequency,
      position: validated.position,
      startDate: validated.startDate,
      weekStart: validated.weekStart,
      nextDate,
      notes: validated.notes,
      updatedAt: now,
    });
  });
}

export async function setRecurringActive(
  id: number,
  active: boolean,
): Promise<void> {
  return runInTransaction(async () => {
    const existing = (await db
      .table('recurringTransactions')
      .get(id)) as RecurringTransaction | undefined;
    if (!existing) {
      throw new ValidationError('التكرار غير موجود.');
    }
    await db.table('recurringTransactions').update(id, {
      isActive: active,
      updatedAt: Date.now(),
    });
  });
}

export async function deleteRecurringTransaction(
  id: number,
): Promise<void> {
  return runInTransaction(async () => {
    const existing = (await db
      .table('recurringTransactions')
      .get(id)) as RecurringTransaction | undefined;
    if (!existing) {
      throw new ValidationError('التكرار غير موجود.');
    }
    // الحركات المُنشأة سابقاً حركات عادية — لا تُمس.
    await db.table('recurringTransactions').delete(id);
  });
}

export async function listRecurringTransactions(): Promise<
  RecurringTransaction[]
> {
  const rows = (await db
    .table('recurringTransactions')
    .toArray()) as RecurringTransaction[];
  return rows.sort((a, b) => a.createdAt - b.createdAt);
}

/* ---------- التمويل الآلي — مواصفة 2.17.0 §5.2 ---------- */

/**
 * يوِّل كل قاعدة نشطة استحقاقها بلغ اليوم (الفائت كله) عبر مسار
 * إنشاء الحركة القائم نفسه، داخل معاملة واحدة ذرية: إما يكتمل التمويل
 * أو لا يكتب شيئاً ويعاد في الفتح التالي.
 */
export async function materializeDueRecurring(
  todayISOValue: string,
): Promise<void> {
  return runInTransaction(async () => {
    const rules = (await db
      .table('recurringTransactions')
      .toArray()) as RecurringTransaction[];

    for (const rule of rules) {
      if (!rule.isActive) continue;
      if (rule.nextDate > todayISOValue) continue;

      let nextDate = rule.nextDate;
      let lastCreated: string | undefined = undefined;
      let guard = 0;

      while (nextDate <= todayISOValue) {
        guard += 1;
        if (guard > MATERIALIZE_MAX_OCCURRENCES) {
          throw new ValidationError(
            'حلقة تكرار غير صالحة في قاعدة متكررة.',
          );
        }

        // مسار إنشاء الحركة القائم بكل قيوده — لا مسار ثانٍ.
        await createStandardEvent({
          type: rule.type,
          walletId: rule.walletSourceId,
          amountStored: rule.amount,
          date: nextDate,
          categoryId: rule.categoryId,
          notes: rule.notes,
        });
        lastCreated = nextDate;

        const probe = nextOccurrenceProbe(nextDate);
        const advanced = generateScheduleDates({
          frequency: rule.frequency,
          position: rule.position,
          count: 1,
          startDate: probe,
          weekStart: rule.weekStart,
        })[0];
        if (advanced <= nextDate) {
          throw new ValidationError(
            'حلقة تكرار غير صالحة في قاعدة متكررة.',
          );
        }
        nextDate = advanced;
      }

      if (lastCreated !== undefined) {
        await db.table('recurringTransactions').update(rule.id, {
          nextDate,
          lastCreatedDate: lastCreated,
          updatedAt: Date.now(),
        });
      }
    }
  });
}

function nextOccurrenceProbe(lastDate: string): string {
  const [y, m, d] = lastDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + 1);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const out = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${out}`;
}
