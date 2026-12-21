import { toStoredAmount } from '../../domain/mathService';
import { normalizeDigits } from './amountInput';

/**
 * نطاق المبلغ في مرشحات السجل (الموجة 5 — د2): يكتب المستخدم الحدين
 * بوحدات العرض كما يراها (500 يعني 500 لا 5,000,000) وبأي نظام أرقام،
 * وتُحوَّل هنا إلى وحدات التخزين (×10^4) التي تحملها الحركة، فيُقارَن
 * النطاق بالمبالغ المخزّنة مباشرة بلا تحويل لكل صف.
 */
export interface AmountRangeBounds {
  /** الحد الأدنى بوحدات التخزين، أو null إن لم يُكتب أو لم يكن رقماً. */
  min: number | null;
  max: number | null;
}

/**
 * نص خانة (أي نظام أرقام، بفواصل الآلاف أو بلا) إلى حدّ بوحدات التخزين.
 * يعيد null للنص الفارغ أو غير الرقمي — فيبقى الطرف مفتوحاً كما لو لم
 * يُكتب. النقطة في آخر العدد (12.) مقبولة أثناء الكتابة.
 */
export function parseAmountBound(raw: string): number | null {
  const plain = normalizeDigits(raw).replace(/,/g, '').trim();
  if (!/^\d+(\.\d*)?$/.test(plain)) return null;
  try {
    return toStoredAmount(plain.replace(/\.$/, ''));
  } catch {
    // فوق سقف التخزين: حدٌّ لا معنى له، يُعامل كغير مكتوب
    return null;
  }
}

export function parseAmountRange(fromRaw: string, toRaw: string): AmountRangeBounds {
  return { min: parseAmountBound(fromRaw), max: parseAmountBound(toRaw) };
}

/**
 * هل يمرّ حدثٌ في نطاق المبلغ؟ النطاق مغلق من الطرفين (الطرفان
 * يدخلان). تمرّ الحركة إن وقع مبلغ مصدرها أو مبلغ وجهتها (للتحويل
 * بين عملتين) داخل النطاق؛ بلا حدود (\{min:null,max:null\}) يمرّ كل شيء.
 */
export function eventAmountWithinRange(
  amount: number,
  destinationAmount: number | undefined,
  bounds: AmountRangeBounds,
): boolean {
  if (bounds.min === null && bounds.max === null) return true;
  const inside = (value: number) =>
    (bounds.min === null || value >= bounds.min) &&
    (bounds.max === null || value <= bounds.max);
  return (
    inside(amount) ||
    (destinationAmount !== undefined && inside(destinationAmount))
  );
}
