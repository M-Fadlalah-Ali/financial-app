/**
 * توحيد نظام الأرقام (بند ب3 من ملاحظات صاحب المشروع):
 * يقبل أي أرقام (إنكليزية/عربية مشرقية/فارسية) ويحولها دائماً
 * إلى أرقام إنكليزية (اللاتينية) — وهو ما يُخزَّن.
 * يُحوَّل أيضاً الفاصل العشري العربي «٫» إلى النقطة، ويُحذف فاصل
 * الآلاف العربي «٬» كما نحذف الفواصل الإنجليزية لاحقاً.
 */
export function normalizeDigits(input: string): string {
  return input
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, '.')
    .replace(/٬/g, '');
}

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
 * كي يُحاور formatAmountInput لكن بلا فواصل آلاف — مخصص لحقول
 * سعر الصرف، لأن parseExchangeRate لا يقبل الفواصل.
 * يطبّق تطبيع الأرقام ذاته (ب3): أي نظام أرقام يصير إنكليزياً.
 */
export function formatPlainInput(raw: string): string {
  return normalizeDigits(raw).replace(/[^\d.]/g, '');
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