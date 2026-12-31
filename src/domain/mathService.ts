/**
 * Money values use INTEGER storage with a uniform precision of 4 decimal
 * places, regardless of the currency display precision.
 *
 * Reference: 03 §6.1
 *
 * JavaScript number is used for the public money representation.
 * Therefore the stored integer is restricted to Number.MAX_SAFE_INTEGER
 * to preserve exact integer representation. This is an implementation
 * safety boundary, not a restriction on the number of input digits stated
 * in 03 §6.1.
 *
 * Reference: 03 §6.1
 */

export const MAX_SAFE_STORED_AMOUNT = 9007199254740991;

const STORAGE_DECIMAL_PLACES = 4;
const STORAGE_SCALE = 10_000n;
const MAX_SAFE_STORED_AMOUNT_BIGINT =
  BigInt(MAX_SAFE_STORED_AMOUNT);

const MONEY_STORAGE_LIMIT_ERROR =
  'المبلغ يتجاوز الحد الآمن للتخزين الدقيق.';

function parseDecimal(
  decimal: string
): {
  sign: 1n | -1n;
  integerPart: string;
  fractionPart: string;
} {
  const normalized = decimal.trim();

  const match =
    /^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))$/.exec(
      normalized
    );

  if (!match) {
    throw new TypeError(`Invalid numeric input: ${decimal}`);
  }

  return {
    sign: match[1] === '-' ? -1n : 1n,
    integerPart: match[2] ?? '0',
    fractionPart: match[3] ?? match[4] ?? ''
  };
}

function roundDecimalToInteger(
  decimal: string
): bigint {
  const {
    sign,
    integerPart,
    fractionPart
  } = parseDecimal(decimal);

  const integer = BigInt(integerPart);

  if (fractionPart.length === 0) {
    return sign * integer;
  }

  const firstFractionDigit =
    fractionPart.charCodeAt(0) - 48;

  const remainingFraction =
    fractionPart.slice(1);

  const hasRemainingFraction =
    /[1-9]/.test(remainingFraction);

  /*
   * Half Up Toward +∞.
   *
   * Positive exact half rounds upward.
   * Negative exact half rounds toward zero.
   *
   * Reference: 03 §6.11
   */
  const increment =
    sign > 0n
      ? firstFractionDigit >= 5
      : firstFractionDigit > 5 ||
        (
          firstFractionDigit === 5 &&
          hasRemainingFraction
        );

  return sign * (
    integer + (increment ? 1n : 0n)
  );
}

function roundDecimalToScale(
  decimal: string,
  decimalPlaces: number
): bigint {
  if (
    !Number.isInteger(decimalPlaces) ||
    decimalPlaces < 0
  ) {
    throw new RangeError(
      `Invalid decimal places: ${decimalPlaces}`
    );
  }

  const {
    sign,
    integerPart,
    fractionPart
  } = parseDecimal(decimal);

  const digits =
    `${integerPart}${fractionPart}`
      .replace(/^0+(?=\d)/, '') || '0';

  const unscaled = BigInt(digits);
  const currentScale = fractionPart.length;

  if (currentScale <= decimalPlaces) {
    return sign *
      unscaled *
      10n ** BigInt(
        decimalPlaces - currentScale
      );
  }

  const divisor =
    10n ** BigInt(
      currentScale - decimalPlaces
    );

  const quotient =
    unscaled / divisor;

  const remainder =
    unscaled % divisor;

  const half = divisor / 2n;

  /*
   * Half Up Toward +∞.
   *
   * Positive exact half rounds upward.
   * Negative exact half rounds toward zero.
   *
   * Reference: 03 §6.11
   */
  const increment =
    sign > 0n
      ? remainder >= half
      : remainder > half;

  return sign * (
    quotient + (increment ? 1n : 0n)
  );
}

/**
 * Converts an amount to the uniform 4-decimal storage unit.
 *
 * Reference: 03 §6.1
 * Reference: 03 §6.11
 */
export function toStoredAmount(
  input: number | string
): number {
  const decimal =
    typeof input === 'number'
      ? String(input)
      : input;

  const stored =
    roundDecimalToScale(
      decimal,
      STORAGE_DECIMAL_PLACES
    );

  const absoluteStored =
    stored < 0n
      ? -stored
      : stored;

  if (
    absoluteStored >
    MAX_SAFE_STORED_AMOUNT_BIGINT
  ) {
    throw new RangeError(
      MONEY_STORAGE_LIMIT_ERROR
    );
  }

  return Number(stored);
}

/**
 * Converts a stored amount to the base display value.
 *
 * Reference: 03 §6.1
 */
export function toDisplayAmount(
  value: number
): number {
  return value / Number(STORAGE_SCALE);
}

/**
 * Rounds to the nearest minor unit using
 * Half Up Toward +∞.
 *
 * Reference: 03 §6.1
 * Reference: 03 §6.11
 */
export function roundMinorUnits(
  value: number
): number {
  return Number(
    roundDecimalToInteger(
      String(value)
    )
  );
}

/**
 * Converts a stored amount to the currency display
 * precision and applies Half Up Toward +∞.
 *
 * Reference: 03 §6.1
 * Reference: 03 §6.11
 */
export function roundStoredToDisplay(
  stored: number,
  decimalPlaces: number
): number {
  if (
    !Number.isInteger(decimalPlaces) ||
    decimalPlaces < 0
  ) {
    throw new RangeError(
      `Invalid decimal places: ${decimalPlaces}`
    );
  }

  const storedInteger =
    BigInt(String(stored));

  if (
    decimalPlaces >= STORAGE_DECIMAL_PLACES
  ) {
    return Number(storedInteger) /
      Number(STORAGE_SCALE);
  }

  const divisor =
    10n ** BigInt(
      STORAGE_DECIMAL_PLACES -
      decimalPlaces
    );

  const absoluteStored =
    storedInteger < 0n
      ? -storedInteger
      : storedInteger;

  const quotient =
    absoluteStored / divisor;

  const remainder =
    absoluteStored % divisor;

  const half =
    divisor / 2n;

  const negative =
    storedInteger < 0n;

  /*
   * Half Up Toward +∞.
   *
   * Positive exact half rounds upward.
   * Negative exact half rounds toward zero.
   *
   * Reference: 03 §6.11
   */
  const increment = negative
    ? remainder > half
    : remainder >= half;

  const roundedAbsolute =
    quotient +
    (increment ? 1n : 0n);

  const rounded =
    negative
      ? -roundedAbsolute
      : roundedAbsolute;

  return Number(rounded) /
    Number(
      10n ** BigInt(decimalPlaces)
    );
}

/**
 * توحيد نظام الأرقام (بند ب3 من ملاحظات صاحب المشروع):
 * يقبل أي أرقام (إنكليزية/عربية مشرقية/فارسية) ويحولها دائماً
 * إلى أرقام إنكليزية (اللاتينية) — وهو ما يُخزَّن.
 * يُحوَّل أيضاً الفاصل العشري العربي «٫» إلى النقطة، ويُحذف فاصل
 * الآلاف العربي «٬» كما نحذف الفواصل الإنجليزية لاحقاً.
 *
 * 2.37.0: انتقل من app/utils/amountInput إلى هنا (طبقة المجال) لأن
 * parseExchangeRate صار يطبّقه بعد توحيد تنسيق حقل السعر — والمجال
 * لا يستورد من طبقة الواجهة. amountInput يعيد تصديره كما هو.
 */
export function normalizeDigits(input: string): string {
  return input
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, '.')
    .replace(/٬/g, '');
}
