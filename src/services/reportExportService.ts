import { db } from '../db/database';
import {
  getDebtsReport,
  getIncomeExpenseReport,
  getTransfersReport,
  getWalletMovementReport,
} from './reportService';
import type {
  ReportsExportBundle,
  IncomeExpenseSection,
  WalletMovementSection,
  TransferExportRow,
  TransfersSection,
} from '../domain/reportExport';

/* ---------- الحزمة الموحدة — مواصفة 2.16.0 §4.1 ---------- */

/**
 * يبني حزمة التصدير الموحدة: الأقسام الأربعة بفترة واحدة، والعملات
 * والمحافظ أقساماً داخلها (الاشتراط الحرفي: زر واحد يخرج الكل معاً).
 * قراءة صرف عبر دوال التقارير القائمة نفسها — لا مصدر رقم ثانٍ ولا
 * كتابة في أي جدول.
 *
 * ملاحظة التماسك: الاستدعاءات متتالية لا داخل معاملة واحدة، فخدمات
 * التقارير تقرأ كل واحدة بقناعتها — لحظة بناء الحزمة هي لحظة اكتمالها.
 */
export async function buildAllReportsExport(
  dateRange?: { from?: string; to?: string },
): Promise<ReportsExportBundle> {
  const currencies = (
    (await db.table('currencies').toArray()) as Array<{
      id: number;
      code: string;
      symbol: string;
      isArchived: boolean;
    }>
  ).filter((c) => !c.isArchived);
  const currencyById = new Map(currencies.map((c) => [c.id, c]));

  const wallets = (
    (await db.table('wallets').toArray()) as Array<{
      id: number;
      name: string;
      currencyId: number;
      isArchived: boolean;
    }>
  ).filter((w) => !w.isArchived);
  const walletById = new Map(
    ((await db.table('wallets').toArray()) as Array<{
      id: number;
      name: string;
      currencyId: number;
    }>).map((w) => [w.id, w]),
  );

  // §1 الإيرادات والمصروفات — قسم فرعي لكل عملة نشطة.
  const incomeExpense: IncomeExpenseSection[] = [];
  for (const c of currencies) {
    const report = await getIncomeExpenseReport({
      dateRange,
      currencyId: c.id,
    });
    incomeExpense.push({
      currencyCode: c.code,
      currencySymbol: c.symbol,
      report,
    });
  }

  // §2 حركة المحفظة — قسم لكل محفظة غير مؤرشفة باسمها وعملتها.
  const walletMovements: WalletMovementSection[] = [];
  for (const w of wallets) {
    const rows = await getWalletMovementReport(w.id, { dateRange });
    const cur = currencyById.get(w.currencyId);
    walletMovements.push({
      walletId: w.id,
      walletName: w.name,
      currencyCode: cur?.code ?? '—',
      currencySymbol: cur?.symbol,
      rows,
    });
  }

  // §3 التحويلات — مجموعة لكل عملة محفظة مصدر، بأسماء الطرفين.
  const transferRows = await getTransfersReport({ dateRange });
  const groups = new Map<number, TransferExportRow[]>();
  for (const r of transferRows) {
    const source = walletById.get(r.transfer.sourceWalletId);
    const destination =
      r.transfer.destinationWalletId !== undefined
        ? walletById.get(r.transfer.destinationWalletId)
        : undefined;
    const currencyId = source?.currencyId ?? 0;
    const bucket = groups.get(currencyId) ?? [];
    bucket.push({
      transfer: r.transfer,
      feeAmount: r.feeAmount,
      fromName: source?.name ?? '—',
      toName: destination?.name ?? '—',
    });
    groups.set(currencyId, bucket);
  }
  const transfers: TransfersSection[] = [...groups.entries()].map(
    ([currencyId, rows]) => {
      const cur = currencyById.get(currencyId);
      return {
        currencyCode: cur?.code ?? '—',
        currencySymbol: cur?.symbol,
        rows,
      };
    },
  );

  // §4 الديون — حالة لحظية بلا فترة وبكل الحالات (القرار المجمد).
  const debts = await getDebtsReport({ status: 'all' });

  return {
    exportedAt: new Date().toISOString(),
    dateRange,
    incomeExpense,
    walletMovements,
    transfers,
    debts,
  };
}
