import { describe, expect, it } from 'vitest';

import type { Debt } from '../../src/db/types';
import { summarizeActiveDebts } from '../../src/services/debtSummaryService';

/** دين أدنى بالحقول التي يحتاجها التلخيص وحكم المتأخر فقط. */
function debt(
  partial: Partial<Debt> & Pick<Debt, 'type' | 'currencyId' | 'remainingAmount'>,
): Debt {
  return {
    id: partial.id ?? 1,
    personId: partial.personId ?? 1,
    type: partial.type,
    currencyId: partial.currencyId,
    originalAmount: partial.originalAmount ?? partial.remainingAmount,
    remainingAmount: partial.remainingAmount,
    status: partial.status ?? 'active',
    isArchived: partial.isArchived ?? false,
    dueDate: partial.dueDate,
    createdAt: partial.createdAt ?? 0,
    updatedAt: partial.updatedAt ?? 0,
  } as Debt;
}

describe('summarizeActiveDebts — الجولة 5 (2.35.0)', () => {
  it('بطاقتا «لي» و«عليّ»: تجميع المتبقي النشط على العملة', () => {
    const rows = summarizeActiveDebts(
      [
        debt({ type: 'RECEIVABLE', currencyId: 1, remainingAmount: 500_000 }),
        debt({ type: 'RECEIVABLE', currencyId: 1, remainingAmount: 250_000 }),
        debt({ type: 'PAYABLE', currencyId: 1, remainingAmount: 300_000 }),
        // عملة ثانية مستقلة بذاتها.
        debt({ type: 'PAYABLE', currencyId: 2, remainingAmount: 80_000 }),
      ],
      '2026-12-25',
    );

    expect(rows).toHaveLength(2);
    const sar = rows.find((r) => r.currencyId === 1);
    expect(sar?.receivable).toBe(750_000);
    expect(sar?.payable).toBe(300_000);
    expect(sar?.overdueReceivable).toBe(0);
    expect(sar?.overduePayable).toBe(0);
    const other = rows.find((r) => r.currencyId === 2);
    expect(other?.payable).toBe(80_000);
    expect(other?.receivable).toBe(0);
  });

  it('المسدد والمؤرشف وصفر المتبقي لا يدخلون البطاقات', () => {
    const rows = summarizeActiveDebts(
      [
        debt({
          type: 'RECEIVABLE',
          currencyId: 1,
          remainingAmount: 0,
          status: 'settled',
        }),
        debt({
          type: 'RECEIVABLE',
          currencyId: 1,
          remainingAmount: 700_000,
          isArchived: true,
        }),
        debt({
          type: 'PAYABLE',
          currencyId: 1,
          remainingAmount: 0,
        }),
      ],
      '2026-12-25',
    );

    expect(rows).toEqual([]);
  });

  it('المتأخر يحتسب بنفس حكم تنبيهات الديون — قبل الاستحقاق ليس متأخراً', () => {
    const rows = summarizeActiveDebts(
      [
        debt({
          type: 'RECEIVABLE',
          currencyId: 1,
          remainingAmount: 400_000,
          dueDate: '2026-12-01',
        }),
        debt({
          type: 'RECEIVABLE',
          currencyId: 1,
          remainingAmount: 100_000,
          dueDate: '2026-12-30',
        }),
        debt({
          type: 'PAYABLE',
          currencyId: 1,
          remainingAmount: 200_000,
          dueDate: '2026-12-01',
        }),
      ],
      '2026-12-25',
    );

    const sar = rows[0];
    // المتأخر من «لي»: ٤٠٠٬٠٠٠ فقط — دين ١٠٠٬٠٠٠ استحقاقه بعد اليوم.
    expect(sar.overdueReceivable).toBe(400_000);
    expect(sar.receivable).toBe(500_000);
    expect(sar.overduePayable).toBe(200_000);
  });
});
