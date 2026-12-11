import { db } from '../db/database';
import type {
  Budget,
  Category,
  Currency,
  FinancialEvent,
  Wallet,
} from '../db/types';
import { ValidationError } from '../db/errors';
import { runInTransaction } from '../db/transaction';
import { toStoredAmount } from '../domain/mathService';

/*
 * خدمة الميزانية الشهرية (ع5.3 — 2.11.0 §2-§3).
 *
 * العقد المجمّد:
 * — سقف واحد لكل (تصنيف، شهر) عبر الفهرس الفريد &[categoryId+month]،
 *   وsetBudget = upsert لا صف مزدوج.
 * — دلالة الإنفاق مطابقة لـnetExpense في تقرير الإيراد والمصروف
 *   (01 §10.1): EXPENSE وTRANSFER_FEE تُضاف وRETURN_EXPENSE تُطرح،
 *   وحدود الشهر بمقارنة بادئة 'YYYY-MM' على الحركات المؤرَّخة فقط.
 * — لا تحويل عملات صامت: الإنفاق بعملة الميزانية فقط، والمصروف بعملات
 *   أخرى يرفع hasOtherCurrencySpending ولا يُخمَّن (2.11.0 قاعدة 3).
 */

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/** أنواع الأحداث التي ترفع الإنفاق — مطابقة لعقد المواصفة §3. */
const SPENDING_ADD_TYPES = ['EXPENSE', 'TRANSFER_FEE'] as const;
const SPENDING_SUBTRACT_TYPE = 'RETURN_EXPENSE' as const;

/** صف حالة ميزانية واحدة كما يعرضه 02 §2.4. */
export interface BudgetStatusRow {
  budget: Budget;
  /** ناقص إن حُذف التصنيف بمعزل عن حرس الحذف — دفاعي. */
  category?: Category;
  currency?: Currency;
  spent: number;
  remaining: number;
  percent: number;
  /** وُجد مصروف بالتصنيف والشهر بعملة أخرى استُبعد من spent. */
  hasOtherCurrencySpending: boolean;
}

/** صف ملخص لكل عملة كما يعرضه 02 §1.1 و02 §2.3. */
export interface MonthSummaryRow {
  currencyId: number;
  currency?: Currency;
  totalBudget: number;
  totalSpent: number;
}

export interface SetBudgetInput {
  categoryId: number;
  month: string;
  /** قيمة العرض (رقم أو نص) — تُحوَّل داخلياً عبر toStoredAmount. */
  amount: number | string;
  currencyId: number;
}

/** يتحقق من صيغة الشهر 'YYYY-MM' بصرامة — 2.11.0 §1. */
export function assertValidMonth(month: string): void {
  if (typeof month !== 'string' || !MONTH_PATTERN.test(month)) {
    throw new ValidationError(
      `Invalid budget month: expected 'YYYY-MM', got ${JSON.stringify(month)}.`,
    );
  }
}

/** يتحقق من المبلغ: موجب وصحيح المخزَّن بعد التحويل الموحّد. */
function parseStoredAmount(amount: number | string): number {
  const raw = typeof amount === 'number' ? String(amount) : amount;
  const trimmed = raw.trim();
  if (
    trimmed === '' ||
    Number.isNaN(Number(trimmed)) ||
    !/^[+]?\d+(\.\d+)?$/.test(trimmed)
  ) {
    throw new ValidationError(`Invalid budget amount: ${raw}.`);
  }
  const stored = toStoredAmount(trimmed);
  if (!Number.isInteger(stored) || stored <= 0) {
    throw new ValidationError('Budget amount must be positive.');
  }
  return stored;
}

async function assertCategoryBudgetable(categoryId: number): Promise<Category> {
  const category = await db.table('categories').get(categoryId);
  if (!category) {
    throw new ValidationError(`Category ${categoryId} not found.`);
  }
  // الميزانية تتبع الإنفاق — تصنيف إيراد صرفي لا معنى له هنا (§3).
  if (category.type !== 'EXPENSE' && category.type !== 'BOTH') {
    throw new ValidationError(
      `Budget requires an EXPENSE or BOTH category, got ${category.type}.`,
    );
  }
  if (category.isArchived) {
    throw new ValidationError(
      'Budget requires an active category — the category is archived.',
    );
  }
  return category as Category;
}

async function assertActiveCurrency(currencyId: number): Promise<Currency> {
  const currency = await db.table('currencies').get(currencyId);
  if (!currency) {
    throw new ValidationError(`Currency ${currencyId} not found.`);
  }
  if (currency.isArchived) {
    throw new ValidationError(
      'Budget requires an active currency — the currency is archived.',
    );
  }
  return currency as Currency;
}

/**
 * ينشئ أو يحدّث سقف (تصنيف، شهر) — upsert داخل معاملة (§3).
 * يعيد معرف الصف الناتج.
 */
export async function setBudget(input: SetBudgetInput): Promise<number> {
  assertValidMonth(input.month);
  const storedAmount = parseStoredAmount(input.amount);
  await assertCategoryBudgetable(input.categoryId);
  await assertActiveCurrency(input.currencyId);

  return runInTransaction(async () => {
    const existing = await db
      .table('budgets')
      .where('[categoryId+month]')
      .equals([input.categoryId, input.month])
      .first();

    if (existing) {
      await db.table('budgets').update(existing.id as number, {
        amount: storedAmount,
        currencyId: input.currencyId,
        updatedAt: Date.now(),
      });
      return existing.id as number;
    }

    const now = Date.now();
    const id = await db.table('budgets').add({
      categoryId: input.categoryId,
      month: input.month,
      currencyId: input.currencyId,
      amount: storedAmount,
      createdAt: now,
      updatedAt: now,
    });
    return id as number;
  });
}

/** يحدّث سقف ميزانية قائمة فقط — الهوية (تصنيف/شهر/عملة) لا تتغير (§2). */
export async function updateBudgetAmount(
  id: number,
  amount: number | string,
): Promise<void> {
  const storedAmount = parseStoredAmount(amount);
  await runInTransaction(async () => {
    const existing = await db.table('budgets').get(id);
    if (!existing) {
      throw new ValidationError(`Budget ${id} not found.`);
    }
    await db.table('budgets').update(id, {
      amount: storedAmount,
      updatedAt: Date.now(),
    });
  });
}

/** يحذف صف الميزانية فقط — لا يمس أي حركة (§3). */
export async function deleteBudget(id: number): Promise<void> {
  await runInTransaction(async () => {
    const existing = await db.table('budgets').get(id);
    if (!existing) {
      throw new ValidationError(`Budget ${id} not found.`);
    }
    await db.table('budgets').delete(id);
  });
}

export async function listBudgetsForMonth(month: string): Promise<Budget[]> {
  assertValidMonth(month);
  return db.table('budgets').where('month').equals(month).toArray();
}

/**
 * يفحص وجود مصروفات مستبعدة: حركات بالتصنيف والشهر نفسه بعملة مصدر
 * أخرى من عملة الميزانية — تُستبعد من spent ولا تُخمَّن (§3).
 */
function hasOtherCurrencySpending(
  events: FinancialEvent[],
  walletById: Map<number, Wallet>,
  budgetCurrencyId: number,
): boolean {
  for (const e of events) {
    if (
      e.type !== 'EXPENSE' &&
      e.type !== 'TRANSFER_FEE' &&
      e.type !== 'RETURN_EXPENSE'
    ) {
      continue;
    }
    const wallet = walletById.get(e.sourceWalletId);
    if (wallet && wallet.currencyId !== budgetCurrencyId) return true;
  }
  return false;
}

/** يحسب الإنفاق الفعلي لميزانية واحدة وفق عقد §3 المجمّد. */
function computeSpent(
  budget: Budget,
  events: FinancialEvent[],
  walletById: Map<number, Wallet>,
): number {
  let spent = 0;
  for (const e of events) {
    // حدود الشهر: بادئة 'YYYY-MM' — الحركات بلا تاريخ مستبعدة.
    if ((e.date ?? '').startsWith(budget.month) === false) continue;
    if (e.categoryId !== budget.categoryId) continue;

    const wallet = walletById.get(e.sourceWalletId);
    // لا تحويل صامت: عملة مصدر أخرى = استبعاد (وليس خطأ ولا خمْناً).
    if (!wallet || wallet.currencyId !== budget.currencyId) continue;

    if ((SPENDING_ADD_TYPES as readonly string[]).includes(e.type)) {
      spent += e.amount;
    } else if (e.type === SPENDING_SUBTRACT_TYPE) {
      spent -= e.amount;
    }
  }
  return spent;
}

/**
 * حالة كل ميزانيات شهر واحد: الميزانية والتصنيف والعملة والإنفاق
 * والمتبقي والنسبة — 2.11.0 §3.
 */
export async function getBudgetStatus(
  month: string,
): Promise<BudgetStatusRow[]> {
  assertValidMonth(month);

  const [budgets, categories, currencies, wallets, events] = await Promise.all([
    listBudgetsForMonth(month),
    db.table('categories').toArray(),
    db.table('currencies').toArray(),
    db.table('wallets').toArray(),
    db.table('financialEvents').toArray(),
  ]);

  const categoryById = new Map<number, Category>();
  for (const c of categories as Category[]) categoryById.set(c.id, c);
  const currencyById = new Map<number, Currency>();
  for (const c of currencies as Currency[]) currencyById.set(c.id, c);
  const walletById = new Map<number, Wallet>();
  for (const w of wallets as Wallet[]) walletById.set(w.id, w);

  const rows: BudgetStatusRow[] = [];
  for (const budget of budgets) {
    const spent = computeSpent(budget, events, walletById);
    rows.push({
      budget,
      category: categoryById.get(budget.categoryId),
      currency: currencyById.get(budget.currencyId),
      spent,
      remaining: budget.amount - spent,
      percent: budget.amount > 0 ? (spent / budget.amount) * 100 : 0,
      hasOtherCurrencySpending: hasOtherCurrencySpending(
        events,
        walletById,
        budget.currencyId,
      ),
    });
  }

  return rows;
}

/**
 * ملخص الشهر لكل عملة فيها ميزانيات: مجموع السقوف ومجموع الإنفاق —
 * للبطاقة على الرئيسية ولرأس شاشة الميزانية (02 §2.3).
 * الترتيب: العملة الأساسية أولاً ثم sortOrder.
 */
export async function getMonthSummary(
  month: string,
): Promise<MonthSummaryRow[]> {
  assertValidMonth(month);

  const [budgets, currencies, wallets, events] = await Promise.all([
    listBudgetsForMonth(month),
    db.table('currencies').toArray(),
    db.table('wallets').toArray(),
    db.table('financialEvents').toArray(),
  ]);

  const currencyById = new Map<number, Currency>();
  for (const c of currencies as Currency[]) currencyById.set(c.id, c);
  const walletById = new Map<number, Wallet>();
  for (const w of wallets as Wallet[]) walletById.set(w.id, w);

  const summary = new Map<number, MonthSummaryRow>();
  for (const budget of budgets) {
    let row = summary.get(budget.currencyId);
    if (!row) {
      row = {
        currencyId: budget.currencyId,
        currency: currencyById.get(budget.currencyId),
        totalBudget: 0,
        totalSpent: 0,
      };
      summary.set(budget.currencyId, row);
    }
    row.totalBudget += budget.amount;
    row.totalSpent += computeSpent(budget, events, walletById);
  }

  return [...summary.values()].sort((a, b) => {
    const primaryA = a.currency?.isPrimary === true ? 1 : 0;
    const primaryB = b.currency?.isPrimary === true ? 1 : 0;
    if (primaryA !== primaryB) return primaryB - primaryA;
    return (a.currency?.sortOrder ?? 0) - (b.currency?.sortOrder ?? 0);
  });
}
