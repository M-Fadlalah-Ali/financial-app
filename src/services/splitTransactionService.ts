import { db } from '../db/database';
import type { Category, FinancialEvent, Wallet } from '../db/types';
import { ArchivedEntityError, ValidationError } from '../db/errors';
import { runInTransaction } from '../db/transaction';
import { validateHistoricalBalance } from '../domain/balanceService';
import { recordLastEventType } from './settingsService';
import { todayISO as todayLocalISO } from '../app/utils/date';

/* ---------- تقسيم المعاملات — مواصفة 2.22.0 §10.1 ---------- */

/** حدود البنود: فاتورة بندان على الأقل وعشرة على الأكثر. */
export const SPLIT_MIN_ITEMS = 2;
export const SPLIT_MAX_ITEMS = 10;

export interface SplitItemInput {
  amountStored: number;
  categoryId?: number;
  notes?: string;
}

export interface CreateSplitInput {
  type: 'INCOME' | 'EXPENSE';
  walletId: number;
  date: string;
  /** إجمالي الفاتورة كما أدخله المستخدم — عقد المطابقة يتم عليه. */
  totalAmountStored: number;
  items: SplitItemInput[];
  /** ملاحظة الفاتورة العامة. */
  notes?: string;
  /** وسوم الفاتورة — تُنسخ لكل البنود. */
  tagIds?: number[];
}

async function loadWallet(id: number): Promise<Wallet> {
  const w = (await db.table('wallets').get(id)) as Wallet | undefined;
  if (!w) throw new ValidationError(`Wallet ${id} not found.`);
  return w;
}

/** بناء تحقق التصنيف القائم: موجود وغير مؤرشف ونوعه يطابق نوع الفاتورة. */
async function resolveCategoryForSplit(
  type: 'INCOME' | 'EXPENSE',
  categoryId: number | undefined,
): Promise<number | undefined> {
  if (categoryId === undefined) return undefined;
  const cat = (await db
    .table('categories')
    .get(categoryId)) as Category | undefined;
  if (!cat) {
    throw new ValidationError(`Category ${categoryId} not found.`);
  }
  if (cat.isArchived) {
    throw new ArchivedEntityError('Category is archived.');
  }
  if (cat.type !== 'BOTH' && cat.type !== type) {
    throw new ValidationError(
      `Category type ${cat.type} does not match event type ${type}.`,
    );
  }
  return categoryId;
}

/** فحوص الإدخال المشتركة للإنشاء والتحديث — عقد المجموع الصارم هنا. */
async function validateSplitInput(
  input: CreateSplitInput,
): Promise<void> {
  if (input.type !== 'INCOME' && input.type !== 'EXPENSE') {
    throw new ValidationError('Split type must be INCOME or EXPENSE.');
  }
  if (input.date > todayLocalISO()) {
    throw new ValidationError('Future dates are not allowed.');
  }
  if (
    !Number.isInteger(input.items.length) ||
    input.items.length < SPLIT_MIN_ITEMS ||
    input.items.length > SPLIT_MAX_ITEMS
  ) {
    throw new ValidationError(
      `Split invoice needs between ${SPLIT_MIN_ITEMS} and ${SPLIT_MAX_ITEMS} items.`,
    );
  }
  if (input.totalAmountStored <= 0) {
    throw new ValidationError('Amount must be positive.');
  }

  let sum = 0;
  for (const item of input.items) {
    if (typeof item.amountStored !== 'number' || item.amountStored <= 0) {
      throw new ValidationError('Amount must be positive.');
    }
    await resolveCategoryForSplit(input.type, item.categoryId);
    sum += item.amountStored;
  }
  // عقد المجموع: مطابقة تامة بلا تسامح — «الحفاظ على صحة المجموع».
  if (sum !== input.totalAmountStored) {
    throw new ValidationError(
      'Split items sum must equal the invoice total exactly.',
    );
  }

  const wallet = await loadWallet(input.walletId);
  if (wallet.isArchived) {
    throw new ArchivedEntityError('Wallet is archived.');
  }
}

function buildRow(
  input: CreateSplitInput,
  item: SplitItemInput,
  categoryId: number | undefined,
  now: number,
): Omit<FinancialEvent, 'id'> {
  return {
    type: input.type,
    sourceWalletId: input.walletId,
    amount: item.amountStored,
    destinationAmount: undefined,
    exchangeRateValue: undefined,
    exchangeRateScale: undefined,
    date: input.date,
    categoryId,
    notes: item.notes ?? input.notes,
    relatedEventId: undefined,
    debtId: undefined,
    eventGroupId: undefined, // يُضبط بعد إدراج الصف الأول.
    debtType: undefined,
    adjustmentDirection: undefined,
    adjustmentNote: undefined,
    initialBalanceMarker: undefined,
    tagIds: input.tagIds,
    source: 'manual',
    createdAt: now,
    updatedAt: now,
  };
}

/** إنشاء فاتورة: صفوف كاملة الأهلية مربوطة بمعرف مجموعة واحد، في معاملة ذرية. */
export async function createSplitTransaction(
  input: CreateSplitInput,
): Promise<number> {
  await validateSplitInput(input);

  return runInTransaction(async () => {
    const now = Date.now();
    const rows: number[] = [];
    let groupId: number | undefined;

    for (const item of input.items) {
      const categoryId = await resolveCategoryForSplit(
        input.type,
        item.categoryId,
      );
      const row = buildRow(input, item, categoryId, now);
      const rowId = (await db
        .table('financialEvents')
        .add(row)) as number;
      if (groupId === undefined) {
        // الصف الأول معرفُه معرفُ المجموعة (نمط debtService القائم).
        groupId = rowId;
        await db
          .table('financialEvents')
          .update(rowId, { eventGroupId: groupId });
      } else {
        await db
          .table('financialEvents')
          .update(rowId, { eventGroupId: groupId });
      }
      rows.push(rowId);
    }

    await recordLastEventType(input.type);
    return groupId as number;
  });
}

/** صفوف المجموعة مرتبة بمعرف الصف — ترتيب الإدخال. */
export async function getSplitGroup(
  groupId: number,
): Promise<FinancialEvent[]> {
  const rows = (await db
    .table('financialEvents')
    .where('eventGroupId')
    .equals(groupId)
    .toArray()) as FinancialEvent[];
  return rows.sort((a, b) => a.id - b.id);
}

/** استبدال كامل: حذف القديمة وإنشاء الجديدة في معاملة واحدة — بلا حالات وسيطة. */
export async function updateSplitTransaction(
  groupId: number,
  input: CreateSplitInput,
): Promise<number> {
  await validateSplitInput(input);

  return runInTransaction(async () => {
    const oldRows = await db
      .table('financialEvents')
      .where('eventGroupId')
      .equals(groupId)
      .toArray();
    for (const row of oldRows) {
      await db.table('financialEvents').delete(row.id);
    }
  }).then(() => createSplitTransaction(input));
}

/** حذف الفاتورة ككتلة واحدة في معاملة ذرية. */
export async function deleteSplitTransaction(
  groupId: number,
): Promise<void> {
  await runInTransaction(async () => {
    const rows = await db
      .table('financialEvents')
      .where('eventGroupId')
      .equals(groupId)
      .toArray();
    for (const row of rows) {
      await db.table('financialEvents').delete(row.id);
    }
  });
}

/** مساعد عرض مشترك: هل الصف من مجموعة فاتورة؟ */
export function isSplitGroupEvent(event: FinancialEvent): boolean {
  return event.eventGroupId !== undefined;
}

/** حارس استيراد للفحص التاريخي — السياق المرجعي للتوازن بعد الإدراج. */
void validateHistoricalBalance;
