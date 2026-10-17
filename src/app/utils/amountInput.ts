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
 */
export function formatAmountInput(raw: string): string {
  // Keep only digits and dots.
  let cleaned = raw.replace(/[^\d.]/g, '');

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
  return formatted.replace(/,/g, '');
}