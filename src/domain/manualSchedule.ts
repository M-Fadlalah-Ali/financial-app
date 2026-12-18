/**
 * Pure validation for manually scheduled plan payments.
 * No database access. No side effects.
 *
 * References:
 *   2.14.0 §3.1 — «الجدولة اليدوية للخطط» (بند قائمة الانتظار 2.2).
 *
 * القاعدة الحاكمة (مواصفة 2.14.0): الإجمالي في الخطة اليدوية مشتق
 * من مجموع دفعاتها — لا مصدر رقم ثانٍ. المبالغ أعداد صحيحة موحدة
 * الدقة (وحدات المخزن scale = 4) فالجمع هنا بلا فاصلة عائمة.
 */

import { ValidationError } from '../db/errors';

/* ---------- Types ---------- */

export interface ManualPaymentInput {
  /** YYYY-MM-DD */
  expectedDate: string;
  /** stored units (positive integer). */
  expectedAmountStored: number;
}

export interface ValidatedManualPayments {
  /** مجموع المبالغ المخزنة (عدد صحيح). */
  total: number;
  /** الدفعات مرتبة تصاعدياً بالتاريخ ثم بترتيب الإدخال (فرز مستقر). */
  sorted: ManualPaymentInput[];
}

/* ---------- Date check ---------- */

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * صرامة التاريخ: الشكل YYYY-MM-DD وتقويم صحيح فعلاً —
 * لا `2026-13-40` ولا `2026-1-5`.
 */
function isValidISODate(s: string): boolean {
  const m = ISO_DATE.exec(s);
  if (!m) return false;
  const y = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12) return false;
  let limit = MONTH_DAYS[month - 1];
  if (month === 2 && isLeapYear(y)) limit = 29;
  return day >= 1 && day <= limit;
}

/* ---------- Public API ---------- */

export function validateManualPayments(
  list: ManualPaymentInput[],
): ValidatedManualPayments {
  if (list.length === 0) {
    throw new ValidationError('الخطة اليدوية تحتاج دفعة واحدة على الأقل.');
  }

  for (const p of list) {
    if (!Number.isFinite(p.expectedAmountStored) || p.expectedAmountStored <= 0) {
      throw new ValidationError('مبلغ الدفعة يجب أن يكون موجباً.');
    }
    if (!isValidISODate(p.expectedDate)) {
      throw new ValidationError('تاريخ الدفعة غير صالح.');
    }
  }

  const sorted = [...list].sort((a, b) =>
    a.expectedDate.localeCompare(b.expectedDate),
  );

  const total = list.reduce((acc, p) => acc + p.expectedAmountStored, 0);

  return { total, sorted };
}
