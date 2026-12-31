import {
  normalizeDigits,
  toStoredAmount,
} from '../../domain/mathService';

/**
 * توحيد نظام الأرقام (بند ب3): يعيش في mathService منذ 2.37.0 لأن
 * parseExchangeRate في طبقة المجال يحتاجه بعد توحيد تنسيق حقل السعر.
 * يُعاد تصديره من هنا كي تبقى نقطة الاستيراد القديمة تعمل.
 */
export { normalizeDigits };

/**
 * Formats a raw numeric input string by adding thousand separators (commas)
 * to the integer part, while keeping a single decimal separator.
 *
 * Examples:
 *   "1000"      → "1,000"
 *   "1234567"   → "1,234,567"
 *   "1234.56"   → "1,234.56"
 *   "0.5"       → "0.5"
 *   ""          → ""
 *   "١٬٢٣٤"     → "1,234"   (أرقام عربية + فاصل آلاف عربي)
 *   "۱۲۳٫۵"     → "123.5"   (أرقام فارسية + فاصلة عشرية عربية)
 *
 * 2.37.0: التنسيق واحد لكل حقول المبالغ وأسعار الصرف معاً — أُلغي وضع
 * «بلا فواصل» الذي كان مخصاصاً لسعر الصرف (كانت الحقول تختلف فيما يراه
 * المستخدم بين الحوارات) وصار parseExchangeRate يقبل الفواصل بنفسه.
 */
export function formatAmountInput(raw: string): string {
  // توحيد الأرقام أولاً، ثم الاحتفاظ بالأرقام والنقاط فقط.
  let cleaned = normalizeDigits(raw).replace(/[^\d.]/g, '');

  // Collapse multiple dots into one.
  const parts = cleaned.split('.');
  if (parts.length > 2) {
    cleaned = parts[0] + '.' + parts.slice(1).join('');
  }

  const [intPart, decPart] = cleaned.split('.');

  // Add thousand separators to the integer part.
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  return decPart !== undefined ? `${formattedInt}.${decPart}` : formattedInt;
}

/**
 * Removes thousand separators from a formatted input string.
 *
 * Examples:
 *   "1,000"     → "1000"
 *   "1,234.56"  → "1234.56"
 */
export function parseAmountInput(formatted: string): string {
  return normalizeDigits(formatted).replace(/,/g, '');
}

/**
 * تحذير حي لسقف التخزين (2.37.0): هل تتجاوز القيمة المكتوبة الحد الآمن
 * للتخزين الدقيق (03 §6.1: 2^53 − 1 وحدة تخزين = 900,719,925,474.0991
 * وحدة عرض)؟ يُحسب بطريق toStoredAmount نفسه الذي يُحفظ به المبلغ،
 * فيظهر التحذير أثناء الكتابة قبل الضغط على الحفظ بدل خطأ بعده.
 * الحد هو حد التخزين نفسه فلا رقم اعتباطي فيه. يعيد false للنص الفارغ
 * أو غير الرقمي (تلك حالات أخرى لها رسائلها) ولا يصحّح إلا عند خطأ
 * السقف تحديداً (RangeError) لا عند خطأ الصيغة (TypeError).
 */
export function exceedsSafeStorageLimit(formatted: string): boolean {
  const plain = parseAmountInput(formatted).trim();
  if (plain === '') return false;
  try {
    toStoredAmount(plain);
    return false;
  } catch (error) {
    return error instanceof RangeError;
  }
}
