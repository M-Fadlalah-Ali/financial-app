import { describe, expect, it } from 'vitest';

import {
  buildReportsCsv,
  buildReportsFilename,
  escapeCsvCell,
  formatCsvAmount,
  type ReportsExportBundle,
} from '../../src/domain/reportExport';

/* ---------- CSV الموحد — مواصفة 2.16.0 §4.2 ---------- */

describe('reportExport — 2.16.0 §4.2', () => {
  it('escapes commas, quotes and newlines in cells', () => {
    expect(escapeCsvCell('عادي')).toBe('عادي');
    expect(escapeCsvCell('به فاصلة, هنا')).toBe('"به فاصلة, هنا"');
    expect(escapeCsvCell('يقول "مرحباً"')).toBe('"يقول ""مرحباً"""');
    expect(escapeCsvCell('سطر\nجديد')).toBe('"سطر\nجديد"');
  });

  it('formats plain decimal amounts without thousands separators', () => {
    // 1,000,000 مخزنة بدقة 2 → "10000.00" بلا فواصل آلاف ولا أرقام هندية.
    expect(formatCsvAmount(1_000_000, 2)).toBe('10000.00');
    expect(formatCsvAmount(0, 0)).toBe('0');
    expect(formatCsvAmount(-500, 3)).toBe('-0.500');
  });

  it('builds the csv with BOM, header line and the four sections in order', () => {
    const bundle: ReportsExportBundle = {
      exportedAt: '2026-12-18T10:00:00.000Z',
      dateRange: { from: '2026-12-01', to: '2026-12-18' },
      incomeExpense: [
        {
          currencyCode: 'SAR',
          currencySymbol: 'ر.س',
          report: {
            incomeRows: [
              { categoryId: 1, categoryName: 'راتب', amount: 500_000, percentage: 100 },
            ],
            expenseRows: [],
            totalIncome: 500_000,
            totalReturnIncome: 0,
            netIncome: 500_000,
            totalExpense: 0,
            totalReturnExpense: 0,
            netExpense: 0,
            net: 500_000,
          },
        },
      ],
      walletMovements: [],
      transfers: [],
      debts: [],
    };

    const csv = buildReportsCsv(
      bundle,
      new Map([['SAR', 2]]),
    );

    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const lines = csv.slice(1).split('\n');
    expect(lines[0]).toContain('تقرير التقارير الأربعة');
    expect(lines.join('\n')).toContain('الإيرادات والمصروفات — SAR');
    expect(lines.join('\n')).toContain('راتب,5000.00,100');
    expect(lines.join('\n')).toContain('حركة المحفظة');
    expect(lines.join('\n')).toContain('التحويلات');
    expect(lines.join('\n')).toContain('الديون (كل الحالات)');
    // الأقسام الخواء تعلن فراغها — الصمت ليس خياراً.
    expect(lines.join('\n')).toContain('لا بيانات');
  });

  it('separates currencies into their own sub-sections with their decimals', () => {
    const bundle: ReportsExportBundle = {
      exportedAt: '2026-12-18T10:00:00.000Z',
      dateRange: { from: '2026-12-01', to: '2026-12-18' },
      incomeExpense: [
        {
          currencyCode: 'SAR',
          currencySymbol: 'ر.س',
          report: {
            incomeRows: [
              { categoryId: 1, categoryName: 'راتب', amount: 500_000, percentage: 100 },
            ],
            expenseRows: [],
            totalIncome: 500_000,
            totalReturnIncome: 0,
            netIncome: 500_000,
            totalExpense: 0,
            totalReturnExpense: 0,
            netExpense: 0,
            net: 500_000,
          },
        },
        {
          currencyCode: 'USD',
          currencySymbol: '$',
          report: {
            incomeRows: [],
            expenseRows: [
              { categoryId: 2, categoryName: 'أكل', amount: 2_500, percentage: 100 },
            ],
            totalIncome: 0,
            totalReturnIncome: 0,
            netIncome: 0,
            totalExpense: 2_500,
            totalReturnExpense: 0,
            netExpense: 2_500,
            net: -2_500,
          },
        },
      ],
      walletMovements: [],
      transfers: [],
      debts: [],
    };

    const csv = buildReportsCsv(
      bundle,
      new Map([
        ['SAR', 2],
        ['USD', 2],
      ]),
    );

    expect(csv).toContain('الإيرادات والمصروفات — SAR');
    expect(csv).toContain('الإيرادات والمصروفات — USD');
    expect(csv).toContain('راتب,5000.00,100');
    expect(csv).toContain('أكل,25.00,100');
  });

  it('names the file from the period or as all-periods', () => {
    expect(buildReportsFilename('2026-12-01', '2026-12-18')).toBe(
      'reports-20261201-20261218.csv',
    );
    expect(buildReportsFilename(undefined, undefined)).toBe(
      'reports-all.csv',
    );
  });
});
