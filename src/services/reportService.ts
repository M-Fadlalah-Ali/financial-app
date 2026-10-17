import { db } from '../db/database';
import type {
  Category,
  Debt,
  DebtStatus,
  DebtType,
  EventType,
  FinancialEvent,
  Person,
} from '../db/types';
import { ValidationError } from '../db/errors';
import { computeRunningBalance } from '../domain/balanceService';

/* ---------- Common types ---------- */

export interface DateRangeFilter {
  from?: string;
  to?: string;
}

export interface IncomeExpenseFilters {
  dateRange?: DateRangeFilter;
  currencyId?: number;
  walletId?: number;
  categoryId?: number;
}

export interface TransferFilters {
  dateRange?: DateRangeFilter;
  walletId?: number;
  currencyId?: number;
}

export interface WalletMovementFilters {
  dateRange?: DateRangeFilter;
  type?: EventType;
  categoryId?: number;
  adjustmentNote?: string;
}

export interface DebtReportFilters {
  personId?: number;
  type?: DebtType | 'all';
  status?: DebtStatus | 'archived' | 'all';
  currencyId?: number;
  dueDateRange?: DateRangeFilter;
}

/* ---------- 10.1 Income & Expense report ---------- */

export interface CategoryRow {
  categoryId: number | null;
  categoryName: string;
  /** Stored amount, signed (returns appear negative). */
  amount: number;
  /** Percentage of net expenses. Only meaningful for expense rows. */
  percentage: number;
}

export interface IncomeExpenseReport {
  incomeRows: CategoryRow[];
  expenseRows: CategoryRow[];
  totalIncome: number;
  totalReturnIncome: number;
  netIncome: number;
  totalExpense: number;
  totalReturnExpense: number;
  netExpense: number;
}

/**
 * Aggregated income & expense report by category.
 * Reference: 01 §10.1
 */
export async function getIncomeExpenseReport(
  filters: IncomeExpenseFilters,
): Promise<IncomeExpenseReport> {
  const events = await db.table('financialEvents').toArray();

  const relevantTypes: EventType[] = [
    'INCOME',
    'EXPENSE',
    'RETURN_EXPENSE',
    'RETURN_INCOME',
    'TRANSFER_FEE',
  ];

  const filtered: FinancialEvent[] = [];
  for (const e of events) {
    if (!relevantTypes.includes(e.type)) continue;

    if (
      filters.dateRange?.from !== undefined &&
      (e.date ?? '') < filters.dateRange.from
    ) {
      continue;
    }
    if (
      filters.dateRange?.to !== undefined &&
      (e.date ?? '') > filters.dateRange.to
    ) {
      continue;
    }
    if (
      filters.walletId !== undefined &&
      e.sourceWalletId !== filters.walletId
    ) {
      continue;
    }
    if (filters.categoryId !== undefined && e.categoryId !== filters.categoryId) {
      continue;
    }
    if (filters.currencyId !== undefined) {
      const w = await db.table('wallets').get(e.sourceWalletId);
      if (!w || w.currencyId !== filters.currencyId) continue;
    }
    filtered.push(e);
  }

  // Group by category.
  const incomeByCategory = new Map<number | null, number>();
  const expenseByCategory = new Map<number | null, number>();

  let totalIncome = 0;
  let totalReturnIncome = 0;
  let totalExpense = 0;
  let totalReturnExpense = 0;

  for (const e of filtered) {
    const key = e.categoryId ?? null;
    switch (e.type) {
      case 'INCOME':
        incomeByCategory.set(key, (incomeByCategory.get(key) ?? 0) + e.amount);
        totalIncome += e.amount;
        break;
      case 'RETURN_INCOME':
        incomeByCategory.set(key, (incomeByCategory.get(key) ?? 0) - e.amount);
        totalReturnIncome += e.amount;
        break;
      case 'EXPENSE':
      case 'TRANSFER_FEE':
        expenseByCategory.set(key, (expenseByCategory.get(key) ?? 0) + e.amount);
        totalExpense += e.amount;
        break;
      case 'RETURN_EXPENSE':
        expenseByCategory.set(key, (expenseByCategory.get(key) ?? 0) - e.amount);
        totalReturnExpense += e.amount;
        break;
      default:
        break;
    }
  }

  const netIncome = totalIncome - totalReturnIncome;
  const netExpense = totalExpense - totalReturnExpense;

  // Resolve category names.
  const allCategories = await db.table('categories').toArray();
  const nameById = new Map<number, string>();
  for (const c of allCategories as Category[]) nameById.set(c.id, c.name);

  const incomeRows: CategoryRow[] = [];
  for (const [key, amount] of incomeByCategory) {
    incomeRows.push({
      categoryId: key,
      categoryName: key === null ? 'غير مصنف' : nameById.get(key) ?? '—',
      amount,
      percentage: 0,
    });
  }

  const expenseRows: CategoryRow[] = [];
  for (const [key, amount] of expenseByCategory) {
    const percentage = netExpense > 0 ? (amount / netExpense) * 100 : 0;
    expenseRows.push({
      categoryId: key,
      categoryName: key === null ? 'غير مصنف' : nameById.get(key) ?? '—',
      amount,
      percentage,
    });
  }

  // Sort by amount descending (larger magnitudes first).
  incomeRows.sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
  expenseRows.sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));

  return {
    incomeRows,
    expenseRows,
    totalIncome,
    totalReturnIncome,
    netIncome,
    totalExpense,
    totalReturnExpense,
    netExpense,
  };
}

/* ---------- 10.2 Wallet movement report ---------- */

export interface WalletMovementRow {
  event: FinancialEvent;
  runningBalance: number;
}

/**
 * Running balance report for a single wallet.
 * - TRANSFER_FEE is excluded (see 01 §10.2).
 * - Filters only affect display; running balance reflects all history.
 * Reference: 01 §10.2
 */
export async function getWalletMovementReport(
  walletId: number,
  filters: WalletMovementFilters = {},
): Promise<WalletMovementRow[]> {
  const wallet = await db.table('wallets').get(walletId);
  if (!wallet) {
    throw new ValidationError(`Wallet ${walletId} not found.`);
  }

  const all = await db.table('financialEvents').toArray();
  const eventsForWallet = all.filter(
    (e) =>
      (e.sourceWalletId === walletId ||
        e.destinationWalletId === walletId) &&
      e.type !== 'TRANSFER_FEE',
  );

  const rows = computeRunningBalance(walletId, eventsForWallet);

  const filtered = rows.filter(({ event }) => {
    if (
      filters.dateRange?.from !== undefined &&
      (event.date ?? '') < filters.dateRange.from
    ) {
      return false;
    }
    if (
      filters.dateRange?.to !== undefined &&
      (event.date ?? '') > filters.dateRange.to
    ) {
      return false;
    }
    if (filters.type !== undefined && event.type !== filters.type) return false;
    if (
      filters.categoryId !== undefined &&
      event.categoryId !== filters.categoryId
    ) {
      return false;
    }
    if (
      filters.adjustmentNote !== undefined &&
      event.adjustmentNote !== filters.adjustmentNote
    ) {
      return false;
    }
    return true;
  });

  // Display newest first.
  return filtered
    .slice()
    .reverse()
    .map(({ event, balance }) => ({
      event,
      runningBalance: balance,
    }));
}

/* ---------- 10.3 Transfers report ---------- */

export interface TransferReportRow {
  transfer: FinancialEvent;
  feeAmount: number;
}

/**
 * Transfers report with fee joined from the same event group.
 * Reference: 01 §10.3
 */
export async function getTransfersReport(
  filters: TransferFilters = {},
): Promise<TransferReportRow[]> {
  const transfers = await db
    .table('financialEvents')
    .where('type')
    .equals('TRANSFER')
    .toArray();

  const result: TransferReportRow[] = [];

  for (const t of transfers) {
    if (
      filters.dateRange?.from !== undefined &&
      (t.date ?? '') < filters.dateRange.from
    ) {
      continue;
    }
    if (
      filters.dateRange?.to !== undefined &&
      (t.date ?? '') > filters.dateRange.to
    ) {
      continue;
    }
    if (
      filters.walletId !== undefined &&
      t.sourceWalletId !== filters.walletId &&
      t.destinationWalletId !== filters.walletId
    ) {
      continue;
    }

    if (filters.currencyId !== undefined) {
      const source = await db.table('wallets').get(t.sourceWalletId);
      const dest = t.destinationWalletId
        ? await db.table('wallets').get(t.destinationWalletId)
        : undefined;
      const matchesSource = source?.currencyId === filters.currencyId;
      const matchesDest = dest?.currencyId === filters.currencyId;
      if (!matchesSource && !matchesDest) continue;
    }

    // Find fee in same group.
    const group = t.eventGroupId ?? t.id;
    const groupEvents = await db
      .table('financialEvents')
      .where('eventGroupId')
      .equals(group)
      .toArray();
    const fee = groupEvents.find((e) => e.type === 'TRANSFER_FEE');

    result.push({
      transfer: t,
      feeAmount: fee?.amount ?? 0,
    });
  }

  // Display newest first.
  result.sort((a, b) => {
    const da = a.transfer.date ?? '';
    const dbb = b.transfer.date ?? '';
    if (da !== dbb) return dbb.localeCompare(da);
    return b.transfer.id - a.transfer.id;
  });

  return result;
}

/* ---------- 10.4 Debts report ---------- */

export interface DebtReportRow {
  debt: Debt;
  personName: string;
  paid: number;
  currencyCode: string;
  currencySymbol?: string;
}

/**
 * Debts report.
 * Default status filter: 'active'.
 * Reference: 01 §10.4
 */
export async function getDebtsReport(
  filters: DebtReportFilters = {},
): Promise<DebtReportRow[]> {
  const debts = await db.table('debts').toArray();
  const people = await db.table('people').toArray();
  const currencies = await db.table('currencies').toArray();

  const personById = new Map<number, Person>();
  for (const p of people as Person[]) personById.set(p.id, p);

  const currencyById = new Map<number, { code: string; symbol?: string }>();
  for (const c of currencies) {
    currencyById.set(c.id, { code: c.code, symbol: c.symbol });
  }

  const status = filters.status ?? 'active';

  const result: DebtReportRow[] = [];

  for (const d of debts) {
    if (filters.personId !== undefined && d.personId !== filters.personId) {
      continue;
    }
    if (
      filters.type !== undefined &&
      filters.type !== 'all' &&
      d.type !== filters.type
    ) {
      continue;
    }
    if (status !== 'all') {
      if (status === 'archived') {
        if (!d.isArchived) continue;
      } else {
        if (d.isArchived) continue;
        if (d.status !== status) continue;
      }
    }
    if (filters.currencyId !== undefined && d.currencyId !== filters.currencyId) {
      continue;
    }
    if (filters.dueDateRange?.from !== undefined) {
      if (d.dueDate === undefined) continue;
      if (d.dueDate < filters.dueDateRange.from) continue;
    }
    if (filters.dueDateRange?.to !== undefined) {
      if (d.dueDate === undefined) continue;
      if (d.dueDate > filters.dueDateRange.to) continue;
    }

    const person = personById.get(d.personId);
    const currency = currencyById.get(d.currencyId);

    result.push({
      debt: d,
      personName: person?.name ?? '—',
      paid: d.originalAmount - d.remainingAmount,
      currencyCode: currency?.code ?? '—',
      currencySymbol: currency?.symbol,
    });
  }

  // Display newest first.
  result.sort((a, b) => b.debt.createdAt - a.debt.createdAt);

  return result;
}
/* ---------- 10.1 (detailed) Income & Expense report ---------- */

export interface DetailedReportRow {
  event: FinancialEvent;
  categoryName: string;
}

export interface IncomeExpenseDetailedReport {
  rows: DetailedReportRow[];
  incomeRows: DetailedReportRow[];
  expenseRows: DetailedReportRow[];
  totalIncome: number;
  totalReturnIncome: number;
  netIncome: number;
  totalExpense: number;
  totalReturnExpense: number;
  netExpense: number;
}

/**
 * Detailed income & expense report: one row per event, no aggregation.
 * Same filter rules as getIncomeExpenseReport; rows sorted newest first.
 */
export async function getIncomeExpenseDetailedReport(
  filters: IncomeExpenseFilters,
): Promise<IncomeExpenseDetailedReport> {
  const events = await db.table('financialEvents').toArray();

  const relevantTypes: EventType[] = [
    'INCOME',
    'EXPENSE',
    'RETURN_EXPENSE',
    'RETURN_INCOME',
    'TRANSFER_FEE',
  ];

  const filtered: FinancialEvent[] = [];
  for (const e of events) {
    if (!relevantTypes.includes(e.type)) continue;

    if (
      filters.dateRange?.from !== undefined &&
      (e.date ?? '') < filters.dateRange.from
    ) {
      continue;
    }
    if (
      filters.dateRange?.to !== undefined &&
      (e.date ?? '') > filters.dateRange.to
    ) {
      continue;
    }
    if (
      filters.walletId !== undefined &&
      e.sourceWalletId !== filters.walletId
    ) {
      continue;
    }
    if (
      filters.categoryId !== undefined &&
      e.categoryId !== filters.categoryId
    ) {
      continue;
    }
    if (filters.currencyId !== undefined) {
      const w = await db.table('wallets').get(e.sourceWalletId);
      if (!w || w.currencyId !== filters.currencyId) continue;
    }
    filtered.push(e);
  }

  filtered.sort((a, b) => {
    const da = a.date ?? '';
    const dbb = b.date ?? '';
    if (da !== dbb) return dbb.localeCompare(da);
    if (a.createdAt !== b.createdAt) return b.createdAt - a.createdAt;
    return b.id - a.id;
  });

  const allCategories = await db.table('categories').toArray();
  const nameById = new Map<number, string>();
  for (const c of allCategories as Category[]) nameById.set(c.id, c.name);

  const rows: DetailedReportRow[] = filtered.map((e) => ({
    event: e,
    categoryName:
      e.categoryId === undefined
        ? 'غير مصنف'
        : nameById.get(e.categoryId) ?? '—',
  }));

  let totalIncome = 0;
  let totalReturnIncome = 0;
  let totalExpense = 0;
  let totalReturnExpense = 0;

  for (const e of filtered) {
    switch (e.type) {
      case 'INCOME':
        totalIncome += e.amount;
        break;
      case 'RETURN_INCOME':
        totalReturnIncome += e.amount;
        break;
      case 'EXPENSE':
      case 'TRANSFER_FEE':
        totalExpense += e.amount;
        break;
      case 'RETURN_EXPENSE':
        totalReturnExpense += e.amount;
        break;
      default:
        break;
    }
  }

  const incomeRows = rows.filter(
    (r) =>
      r.event.type === 'INCOME' || r.event.type === 'RETURN_INCOME',
  );
  const expenseRows = rows.filter(
    (r) =>
      r.event.type === 'EXPENSE' ||
      r.event.type === 'TRANSFER_FEE' ||
      r.event.type === 'RETURN_EXPENSE',
  );

  return {
    rows,
    incomeRows,
    expenseRows,
    totalIncome,
    totalReturnIncome,
    netIncome: totalIncome - totalReturnIncome,
    totalExpense,
    totalReturnExpense,
    netExpense: totalExpense - totalReturnExpense,
  };
}