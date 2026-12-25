import { describe, expect, it } from 'vitest';

import {
  isSplitInvoiceChild,
  isSplitInvoiceHead,
} from '../../src/domain/eventGrouping';

/* ---------- شارة الفاتورة المقسّمة — الجولة 3 (2.33.0) ----------
 * العيب 5 من قراءة تجربة المستخدم: التحويل العادي كان يظهر بشارة
 * «فاتورة · ١ بنود» لأن التجميع يُقرأ من eventGroupId وحده، والتحويل
 * يحمل معرّف المجموعة نفسه. التصنيف الآن يشترط نوعاً مالياً. */

describe('eventGrouping — شارة الفاتورة المقسّمة (الجولة 3 — 2.33.0)', () => {
  it('expense head with its own group is a split head', () => {
    expect(isSplitInvoiceHead({ id: 7, type: 'EXPENSE', eventGroupId: 7 })).toBe(
      true,
    );
  });

  it('income child of the group is a child, not a head', () => {
    const child = { id: 8, type: 'INCOME' as const, eventGroupId: 7 };
    expect(isSplitInvoiceChild(child)).toBe(true);
    expect(isSplitInvoiceHead(child)).toBe(false);
  });

  it('a regular transfer with self group is NOT a split head (العيب 5)', () => {
    const transfer = { id: 9, type: 'TRANSFER' as const, eventGroupId: 9 };
    expect(isSplitInvoiceHead(transfer)).toBe(false);
    expect(isSplitInvoiceChild(transfer)).toBe(false);
  });

  it('a transfer fee is NOT a split child (العيب 5)', () => {
    const fee = { id: 10, type: 'TRANSFER_FEE' as const, eventGroupId: 9 };
    expect(isSplitInvoiceChild(fee)).toBe(false);
    expect(isSplitInvoiceHead(fee)).toBe(false);
  });

  it('events without a group are neither head nor child', () => {
    const plain = {
      id: 11,
      type: 'EXPENSE' as const,
      eventGroupId: undefined,
    };
    expect(isSplitInvoiceHead(plain)).toBe(false);
    expect(isSplitInvoiceChild(plain)).toBe(false);
  });
});
