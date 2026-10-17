import type { Currency } from '../../db/types';
import { roundStoredToDisplay } from '../../domain/mathService';

export function formatAmount(
  stored: number,
  decimalPlaces: number,
): string {
  const display = roundStoredToDisplay(stored, decimalPlaces);
  const fixed = display.toFixed(decimalPlaces);
  const [intPart, decPart] = fixed.split('.');
  const withSeparators = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return decPart !== undefined
    ? `${withSeparators}.${decPart}`
    : withSeparators;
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