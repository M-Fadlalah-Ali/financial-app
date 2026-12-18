import type { Currency } from '../../db/types';
import { roundStoredToDisplay } from '../../domain/mathService';
import { toDisplayDigits } from '../i18n';

export function formatAmount(
  stored: number,
  decimalPlaces: number,
): string {
  const display = roundStoredToDisplay(stored, decimalPlaces);
  const fixed = display.toFixed(decimalPlaces);
  const [intPart, decPart] = fixed.split('.');
  const withSeparators = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const raw = decPart !== undefined
    ? `${withSeparators}.${decPart}`
    : withSeparators;
  // سياسة الأرقام: العرض يتبع لغة الواجهة (٠-٩ مع العربية).
  return toDisplayDigits(raw);
}

export function formatAmountWithSymbol(
  stored: number,
  currency: Currency,
): string {
  const amount = formatAmount(stored, currency.decimalPlaces);
  const symbol = currency.symbol ?? currency.code;
  return `${amount} ${symbol}`;
}

/**
 * أنبوب الأرقام الموحد (ع5 — مواصفة 2.13.0 §3.3): فواصل لاتينية دائماً
 * (فاصلة آلاف ونقطة عشرية) وأرقام العرض تتبع لغة الواجهة — سياسة
 * formatAmount نفسها معممة على النسب وأسعار الصرف وكل رقم معروض.
 */
function groupAndLocalize(raw: string): string {
  const trimmed = raw.replace(/\.0+$/, '');
  const [intPart, decPart] = trimmed.split('.');
  const withSeparators = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const out =
    decPart !== undefined ? `${withSeparators}.${decPart}` : withSeparators;
  return toDisplayDigits(out);
}

/** نسبة مئوية معروضة (بلا رمز ٪ — موضع الرمز لدى الشاشة كما هو). */
export function formatPercent(value: number, decimals = 1): string {
  return groupAndLocalize(value.toFixed(decimals));
}

/** سعر صرف معروض بعدد خاناته العشرية المخزنة. */
export function formatRate(value: number, decimals: number): string {
  return groupAndLocalize(value.toFixed(decimals));
}

/**
 * Bidi-isolated wallet option label.
 * Reference: 02 §4.2.5 (wallet balance in dropdowns).
 *
 * Wraps the amount+symbol in Unicode isolates (U+2068 / U+2069) so mixed
 * Arabic names and Arabic currency symbols (e.g. ل.س) display correctly
 * alongside LTR numbers in RTL contexts.
 */
export function formatWalletOption(
  name: string,
  balanceStored: number,
  currency: Currency,
): string {
  const inner = formatAmountWithSymbol(balanceStored, currency);
  return `${name} \u2014 \u2068${inner}\u2069`;
}