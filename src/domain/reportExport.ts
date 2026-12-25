/**
 * Pure CSV export builder for the four reports — no DOM, no database.
 *
 * References:
 *   2.16.0 §4.2 — «تصدير التقارير» (بند قائمة الانتظار 5.7).
 *
 * الاشتراط الحرفي للبند: زر واحد يخرج كل الأقسام معاً — لا لكل عملة
 * على حدة؛ فالعملات والمحافظ أقسام داخل الملف الواحد. مبالغ الملف
 * عشرية بسيطة بلا فواصل آلاف لصلاحية جداول الحساب، والعملة عمود
 * مستقل، والتسميات العربية منسوخة من الواجهات القائمة نفسها فلا
 * مصدر تسميات ثانٍ.
 */

import type { DebtReportRow } from '../services/reportService';
import type {
  IncomeExpenseReport,
  WalletMovementRow,
} from '../services/reportService';
import type { FinancialEvent } from '../db/types';

/* ---------- Bundle shape (تعبئها الخدمة، تقرأها الواجهة والوحدة) ---------- */

export interface IncomeExpenseSection {
  currencyCode: string;
  currencySymbol?: string;
  report: IncomeExpenseReport;
}

export interface WalletMovementSection {
  walletId: number;
  walletName: string;
  currencyCode: string;
  currencySymbol?: string;
  rows: WalletMovementRow[];
}

export interface TransferExportRow {
  transfer: FinancialEvent;
  feeAmount: number;
  fromName: string;
  toName: string;
}

export interface TransfersSection {
  currencyCode: string;
  currencySymbol?: string;
  rows: TransferExportRow[];
}

export interface ReportsExportBundle {
  /** ISO 8601 — لحظة بناء الحزمة. */
  exportedAt: string;
  dateRange?: { from?: string; to?: string };
  incomeExpense: IncomeExpenseSection[];
  walletMovements: WalletMovementSection[];
  transfers: TransfersSection[];
  debts: DebtReportRow[];
}

/* ---------- Labels (منسوخة من الواجهات القائمة — 2.16.0 §4.2) ---------- */

export const EXPORT_EVENT_TYPE_LABELS: Record<string, string> = {
  INCOME: 'إيراد',
  EXPENSE: 'مصروف',
  TRANSFER: 'تحويل',
  TRANSFER_FEE: 'رسوم تحويل',
  DEBT_CREATION: 'دين',
  DEBT_PAYMENT: 'سداد دين',
  DEBT_RECEIPT: 'قبض دين',
  RETURN_EXPENSE: 'مرتجع مصروف',
  RETURN_INCOME: 'مرتجع إيراد',
  ADJUSTMENT: 'تسوية',
  INITIAL_BALANCE: 'رصيد بدئي',
};

export const EXPORT_DEBT_TYPE_LABELS: Record<string, string> = {
  PAYABLE: 'عليّ',
  RECEIVABLE: 'لي',
};

export const EXPORT_DEBT_STATUS_LABELS: Record<string, string> = {
  active: 'نشط',
  settled: 'مسدَّد',
};

/* ---------- Cell primitives ---------- */

/** الخلية ذات فاصلة أو اقتباس أو سطر جديد تُغلَّف ويُضاعَف الاقتباس. */
export function escapeCsvCell(value: string): string {
  if (/["\n,]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/** عشرية بسيطة بلا فواصل آلاف ولا أرقام هندية — صلاحية الجداول أولاً. */
export function formatCsvAmount(stored: number, decimals: number): string {
  return (stored / 10 ** decimals).toFixed(decimals);
}

function formatPct(p: number): string {
  return Number(p.toFixed(2)).toString();
}

function cell(value: string): string {
  return escapeCsvCell(value);
}

function dateOrDash(date: string | undefined): string {
  return date ?? '—';
}

/* ---------- CSV builder ---------- */

export function buildReportsCsv(
  bundle: ReportsExportBundle,
  decimalsByCode: Map<string, number>,
): string {
  const dec = (code: string | undefined): number =>
    (code !== undefined ? decimalsByCode.get(code) : undefined) ?? 2;

  const lines: string[] = [];

  // الترويسة العامة — مدى الفترة أو «كل الفترات».
  const from = bundle.dateRange?.from ?? 'كل الفترات';
  const to = bundle.dateRange?.to ?? '—';
  lines.push(
    [
      'تقرير التقارير الأربعة',
      `من: ${from}`,
      `إلى: ${to}`,
      `تاريخ التصدير: ${bundle.exportedAt}`,
    ].join(','),
  );
  lines.push('');

  // §1 الإيرادات والمصروفات — قسم فرعي لكل عملة نشطة.
  for (const s of bundle.incomeExpense) {
    const d = dec(s.currencyCode);
    const sym = s.currencySymbol ?? '';
    lines.push(`الإيرادات والمصروفات — ${s.currencyCode}`);

    lines.push(`التصنيف,المبلغ (${cell(sym)}),النسبة %`);
    if (s.report.incomeRows.length === 0) {
      lines.push('لا بيانات في هذه الفترة');
    }
    for (const r of s.report.incomeRows) {
      lines.push(
        `${cell(r.categoryName)},${formatCsvAmount(r.amount, d)},${formatPct(
          r.percentage,
        )}`,
      );
    }
    lines.push(
      `الصافي (إيرادات),${formatCsvAmount(s.report.netIncome, d)}`,
    );
    lines.push('');

    lines.push(`التصنيف,المبلغ (${cell(sym)}),النسبة %`);
    if (s.report.expenseRows.length === 0) {
      lines.push('لا بيانات في هذه الفترة');
    }
    for (const r of s.report.expenseRows) {
      lines.push(
        `${cell(r.categoryName)},${formatCsvAmount(r.amount, d)},${formatPct(
          r.percentage,
        )}`,
      );
    }
    lines.push(
      `الصافي (مصروفات),${formatCsvAmount(s.report.netExpense, d)}`,
    );
    // الجولة 5 (2.35.0): الصافي الختامي للعملة — كما في أعلى شاشة التقرير.
    lines.push(`الصافي,${formatCsvAmount(s.report.net, d)}`);
    lines.push('');
  }
  if (bundle.incomeExpense.length === 0) {
    lines.push('الإيرادات والمصروفات');
    lines.push('لا بيانات في هذه الفترة');
    lines.push('');
  }

  // §2 حركة المحفظة — قسم لكل محفظة باسمها وعملتها.
  if (bundle.walletMovements.length === 0) {
    lines.push('حركة المحفظة');
    lines.push('لا بيانات في هذه الفترة');
    lines.push('');
  }
  for (const s of bundle.walletMovements) {
    const d = dec(s.currencyCode);
    const sym = s.currencySymbol ?? '';
    lines.push(`حركة المحفظة — ${cell(s.walletName)} (${s.currencyCode})`);
    lines.push(
      `التاريخ,البيان,النوع,المبلغ (${cell(sym)}),الرصيد بعد`,
    );
    if (s.rows.length === 0) {
      lines.push('لا بيانات في هذه الفترة');
    }
    for (const r of s.rows) {
      const typeLabel =
        EXPORT_EVENT_TYPE_LABELS[r.event.type] ?? r.event.type;
      lines.push(
        [
          dateOrDash(r.event.date),
          cell(r.event.notes ?? typeLabel),
          typeLabel,
          formatCsvAmount(r.event.amount, d),
          formatCsvAmount(r.runningBalance, d),
        ].join(','),
      );
    }
    lines.push('');
  }

  // §3 التحويلات — مجموعة لكل عملة محفظة مصدر.
  if (bundle.transfers.length === 0) {
    lines.push('التحويلات');
    lines.push('لا بيانات في هذه الفترة');
    lines.push('');
  }
  for (const s of bundle.transfers) {
    const d = dec(s.currencyCode);
    const sym = s.currencySymbol ?? '';
    lines.push(`التحويلات — ${s.currencyCode}`);
    lines.push(`التاريخ,من,إلى,المبلغ (${cell(sym)}),الرسوم`);
    if (s.rows.length === 0) {
      lines.push('لا بيانات في هذه الفترة');
    }
    for (const r of s.rows) {
      lines.push(
        [
          dateOrDash(r.transfer.date),
          cell(r.fromName),
          cell(r.toName),
          formatCsvAmount(r.transfer.amount, d),
          formatCsvAmount(r.feeAmount, d),
        ].join(','),
      );
    }
    lines.push('');
  }

  // §4 الديون — حالة لحظية بلا فترة، بكل الحالات (القرار المجمد).
  lines.push('الديون (كل الحالات)');
  lines.push(
    'الشخص,النوع,الحالة,الأصل,المسدد,المتبقي,الاستحقاق,العملة',
  );
  if (bundle.debts.length === 0) {
    lines.push('لا بيانات في هذه الفترة');
  }
  for (const r of debtsOrdered(bundle.debts)) {
    const d = dec(r.currencyCode);
    const typeLabel =
      EXPORT_DEBT_TYPE_LABELS[r.debt.type] ?? r.debt.type;
    const statusLabel = r.debt.isArchived
      ? 'مؤرشف'
      : (EXPORT_DEBT_STATUS_LABELS[r.debt.status] ?? r.debt.status);
    lines.push(
      [
        cell(r.personName),
        typeLabel,
        statusLabel,
        formatCsvAmount(r.debt.originalAmount, d),
        formatCsvAmount(r.paid, d),
        formatCsvAmount(r.debt.remainingAmount, d),
        dateOrDash(r.debt.dueDate),
        r.currencyCode,
      ].join(','),
    );
  }
  lines.push('');

  return `\uFEFF${lines.join('\n')}`;
}

function debtsOrdered(
  debts: DebtReportRow[],
): DebtReportRow[] {
  return [...debts];
}

/* ---------- Filename ---------- */

function compactIso(iso: string | undefined): string | undefined {
  return iso?.replaceAll('-', '');
}

export function buildReportsFilename(
  from: string | undefined,
  to: string | undefined,
): string {
  const f = compactIso(from);
  const t = compactIso(to);
  if (f === undefined && t === undefined) {
    return 'reports-all.csv';
  }
  return `reports-${f ?? 'all'}-${t ?? 'all'}.csv`;
}
