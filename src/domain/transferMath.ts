/**
 * Pure math for transfer resolution.
 * No database access. No side effects.
 *
 * References:
 *   01 §6.2 — the unified equation.
 *   01 §6.4 — input rules (cases table).
 *   01 §6.5 — output/edit policy.
 *   01 §6.6 — rounding and fee dust.
 *   03 §6.2 — exchange rate storage (value + scale).
 *   03 §6.3 — rate scale when rate is not entered by user.
 *   03 §6.11 — Half Up Toward +∞.
 */

import { ValidationError } from '../db/errors';
import { normalizeDigits } from './mathService';

/* ---------- Types ---------- */

export interface TransferResolutionInput {
  /** true when both wallets share the same currency. */
  sameCurrency: boolean;

  /** When false, fee is treated as 0 and fee input is ignored. */
  feeEnabled: boolean;

  /** Stored units (× 10^4). Source-currency amount. */
  amountStored?: number;

  /** Stored units (× 10^4). Destination-currency amount. */
  destinationAmountStored?: number;

  /** Stored units (× 10^4). In the currency indicated by feeCurrency. */
  feeStored?: number;
  feeCurrency?: 'source' | 'destination';

  /** Exchange rate as value × 10^(-scale). Required for different currencies. */
  rateValue?: number;
  rateScale?: number;
}

export interface TransferResolution {
  amountStored: number;
  destinationAmountStored: number;
  /** Fee stored in source currency, always. */
  feeInSourceStored: number;
  rateValue: number;
  rateScale: number;
  /**
   * May become false if fee rounds to 0.
   * In that case the transfer is treated as fee-less.
   */
  feeEnabled: boolean;
  /** Diagnostic codes for the UI: 'FEE_ROUNDED_TO_ZERO'. */
  warnings: string[];
}

/* ---------- Exchange rate helpers ---------- */

/**
 * Compute exchange rate scale when the user does not supply a rate.
 * Reference: 03 §6.3 — الصيغة المعتمدة:
 *   rate_scale = ⌈log10(amount_stored)⌉ + 1، بحدٍّ أدنى 10.
 * (ج4: كانت تستخدم floor، فتُسقط خانة إسناد كاملة — قياس المثال
 * المرجعي amount_stored = 1,300,000,000 يفترض 11 لا 10؛ backlog 9.3.)
 */
export function computeExchangeRateScale(amountStored: number): number {
  if (amountStored <= 0) {
    throw new ValidationError(
      'amountStored must be positive to compute rate scale.',
    );
  }
  const log10 = Math.log10(amountStored);
  return Math.max(10, Math.ceil(log10) + 1);
}

/**
 * Parse a user-provided exchange rate (e.g. 13000, "13,000" or 13.5) into
 * value + scale, preserving the entered precision. Thousand separators and
 * any digit system are accepted here since 2.37.0: the rate field now
 * shares the unified amount formatting instead of a comma-less mode.
 * Reference: 03 §6.2
 */
export function parseExchangeRate(input: number | string): {
  value: number;
  scale: number;
} {
  // 2.37.0 — توحيد التنسيق: حقل السعر يُنسَّق كالمبالغ (فواصل الآلاف
  // وأي نظام أرقام) فيُطبَّع هنا بالطريق نفسه قبل التحقق.
  const raw = typeof input === 'number' ? String(input) : input;
  const str = normalizeDigits(raw).replace(/,/g, '').trim();

  const match = /^(\d+)(?:\.(\d+))?$/.exec(str);
  if (!match) {
    throw new ValidationError(`Invalid exchange rate: ${input}`);
  }

  const integerPart = match[1];
  const decimalPart = (match[2] ?? '').replace(/0+$/, '');

  const combined = integerPart + decimalPart;
  const value = Number.parseInt(combined, 10);

  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new ValidationError('Exchange rate out of range.');
  }

  return { value, scale: decimalPart.length };
}

/* ---------- BigInt helpers ---------- */

/**
 * Divide two positive BigInts, rounding half up toward +∞.
 * Reference: 03 §6.11
 */
function divideRoundHalfUp(num: bigint, den: bigint): bigint {
  const q = num / den;
  const r = num % den;
  return r * 2n >= den ? q + 1n : q;
}

/* ---------- Main resolver ---------- */

export function resolveTransfer(
  input: TransferResolutionInput,
): TransferResolution {
  const {
    sameCurrency,
    feeEnabled,
    amountStored,
    destinationAmountStored,
    feeStored,
    feeCurrency,
    rateValue,
    rateScale,
  } = input;

  const amountGiven = amountStored !== undefined;
  const destGiven = destinationAmountStored !== undefined;
  const feeGiven = feeStored !== undefined && feeEnabled;
  const rateGiven = rateValue !== undefined && rateScale !== undefined;

  /* ============ Same currency ============ */

  if (sameCurrency) {
    if (!feeEnabled) {
      if (!amountGiven && !destGiven) {
        throw new ValidationError(
          'Same currency without fee: enter at least one amount.',
        );
      }
      const value = amountGiven ? amountStored! : destinationAmountStored!;
      if (value <= 0) {
        throw new ValidationError('Amount must be positive.');
      }
      return {
        amountStored: value,
        destinationAmountStored: value,
        feeInSourceStored: 0,
        rateValue: 0,
        rateScale: 0,
        feeEnabled: false,
        warnings: [],
      };
    }

    // Same currency, fee enabled.
    const count = [amountGiven, destGiven, feeGiven].filter(Boolean).length;
    if (count < 2) {
      throw new ValidationError(
        'Same currency with fee: enter 2 of 3 (amount, destination, fee).',
      );
    }

    let amount = amountStored;
    let dest = destinationAmountStored;
    let fee = feeStored ?? 0;

    if (amountGiven && destGiven) {
      fee = amount! - dest!;
    } else if (amountGiven && feeGiven) {
      dest = amount! - fee;
    } else if (destGiven && feeGiven) {
      amount = dest! + fee;
    }

    if (fee < 0) {
      throw new ValidationError('Fee cannot be negative.');
    }
    if (amount! <= 0) {
      throw new ValidationError('Amount must be positive.');
    }
    if (dest! <= 0) {
      throw new ValidationError('Destination amount must be positive.');
    }
    if (fee >= amount!) {
      throw new ValidationError('Fee must be less than amount.');
    }

    if (fee === 0) {
      return {
        amountStored: amount!,
        destinationAmountStored: dest!,
        feeInSourceStored: 0,
        rateValue: 0,
        rateScale: 0,
        feeEnabled: false,
        warnings: ['FEE_ROUNDED_TO_ZERO'],
      };
    }

    return {
      amountStored: amount!,
      destinationAmountStored: dest!,
      feeInSourceStored: fee,
      rateValue: 0,
      rateScale: 0,
      feeEnabled: true,
      warnings: [],
    };
  }

  /* ============ Different currencies ============ */

  if (!feeEnabled) {
    const count = [amountGiven, destGiven, rateGiven].filter(Boolean).length;
    if (count < 2) {
      throw new ValidationError(
        'Different currency without fee: enter 2 of 3 (amount, destination, rate).',
      );
    }

    if (amountGiven && destGiven && !rateGiven) {
      // Compute rate.
      const rs = computeExchangeRateScale(amountStored!);
      const num = BigInt(destGiven ? destinationAmountStored! : 0) *
        (10n ** BigInt(rs));
      const den = BigInt(amountStored!);
      const value = divideRoundHalfUp(num, den);
      return {
        amountStored: amountStored!,
        destinationAmountStored: destinationAmountStored!,
        feeInSourceStored: 0,
        rateValue: Number(value),
        rateScale: rs,
        feeEnabled: false,
        warnings: [],
      };
    }

    if (amountGiven && rateGiven && !destGiven) {
      // Compute destination.
      const num = BigInt(amountStored!) * BigInt(rateValue!);
      const den = 10n ** BigInt(rateScale!);
      const value = divideRoundHalfUp(num, den);
      const destResolved = Number(value);
      if (destResolved <= 0) {
        throw new ValidationError('Destination amount must be positive.');
      }
      return {
        amountStored: amountStored!,
        destinationAmountStored: destResolved,
        feeInSourceStored: 0,
        rateValue: rateValue!,
        rateScale: rateScale!,
        feeEnabled: false,
        warnings: [],
      };
    }

    if (destGiven && rateGiven && !amountGiven) {
      // Compute amount.
      const num = BigInt(destinationAmountStored!) *
        (10n ** BigInt(rateScale!));
      const den = BigInt(rateValue!);
      const value = divideRoundHalfUp(num, den);
      const amountResolved = Number(value);
      if (amountResolved <= 0) {
        throw new ValidationError('Amount must be positive.');
      }
      return {
        amountStored: amountResolved,
        destinationAmountStored: destinationAmountStored!,
        feeInSourceStored: 0,
        rateValue: rateValue!,
        rateScale: rateScale!,
        feeEnabled: false,
        warnings: [],
      };
    }

    // All three given: check consistency per §6.5 — recompute rate.
    const rs = computeExchangeRateScale(amountStored!);
    const num = BigInt(destinationAmountStored!) * (10n ** BigInt(rs));
    const den = BigInt(amountStored!);
    const value = divideRoundHalfUp(num, den);
    return {
      amountStored: amountStored!,
      destinationAmountStored: destinationAmountStored!,
      feeInSourceStored: 0,
      rateValue: Number(value),
      rateScale: rs,
      feeEnabled: false,
      warnings: ['RATE_RECOMPUTED'],
    };
  }

  /* ---- Different currencies, fee enabled ---- */

  const count = [amountGiven, destGiven, feeGiven, rateGiven].filter(
    Boolean,
  ).length;
  if (count < 3) {
    throw new ValidationError(
      'Different currency with fee: enter 3 of 4 (amount, destination, rate, fee).',
    );
  }

  // Normalize fee to source currency when fee entered in destination.
  // ج5 (المواصفة 01 §6.4 مثال 2): بدون سعر مُدخل، إذا توفراالصادر
  // والمستلم مع الرسوم بعملة الهدف، يُشتق السعر من المعادلة
  // الموحدة: rate = 10^s × (المستلم + الرسوم) ÷ الصادر
  // بدل رفض الحالة كما كان من قبل (عيبة المراجعة 7).
  let activeRateValue = rateValue;
  let activeRateScale = rateScale;
  let feeInSource = feeStored;
  if (feeGiven && feeCurrency === 'destination') {
    if (activeRateValue === undefined || activeRateScale === undefined) {
      if (!amountGiven || !destGiven) {
        throw new ValidationError(
          'Fee in destination currency requires amount and destination to derive the rate, or an explicit exchange rate.',
        );
      }
      const derivedScale = computeExchangeRateScale(amountStored!);
      const rateNum =
        BigInt(destinationAmountStored!) + BigInt(feeStored!);
      const rateDen = BigInt(amountStored!);
      const derived = divideRoundHalfUp(
        rateNum * 10n ** BigInt(derivedScale),
        rateDen,
      );
      if (derived <= 0n) {
        throw new ValidationError('Exchange rate out of range.');
      }
      activeRateValue = Number(derived);
      activeRateScale = derivedScale;
    }
    // feeInSource = feeInDest * 10^scale / value
    const num =
      BigInt(feeStored!) * 10n ** BigInt(activeRateScale);
    const den = BigInt(activeRateValue);
    feeInSource = Number(divideRoundHalfUp(num, den));
  }

  const rs =
    activeRateScale ?? computeExchangeRateScale(amountStored ?? 1);
  const rv = activeRateValue ?? 0;

  // Compute the missing field.
  if (!amountGiven) {
    // amount = destAmount / rate + feeInSource
    const num = BigInt(destinationAmountStored!) * (10n ** BigInt(rs));
    const den = BigInt(rv || 1);
    const base = divideRoundHalfUp(num, den);
    const amount = Number(base) + (feeInSource ?? 0);
    if (amount <= 0) {
      throw new ValidationError('Amount must be positive.');
    }
    return {
      amountStored: amount,
      destinationAmountStored: destinationAmountStored!,
      feeInSourceStored: feeInSource ?? 0,
      rateValue: rv,
      rateScale: rs,
      feeEnabled: (feeInSource ?? 0) > 0,
      warnings: (feeInSource ?? 0) === 0 ? ['FEE_ROUNDED_TO_ZERO'] : [],
    };
  }

  if (!destGiven) {
    // dest = (amount - fee) * rate
    const base = BigInt(amountStored!) - BigInt(feeInSource ?? 0);
    if (base <= 0n) {
      throw new ValidationError('Amount must exceed the fee.');
    }
    const num = base * BigInt(rv || 1);
    const den = 10n ** BigInt(rs);
    const dest = Number(divideRoundHalfUp(num, den));
    if (dest <= 0) {
      throw new ValidationError('Destination amount must be positive.');
    }
    return {
      amountStored: amountStored!,
      destinationAmountStored: dest,
      feeInSourceStored: feeInSource ?? 0,
      rateValue: rv,
      rateScale: rs,
      feeEnabled: (feeInSource ?? 0) > 0,
      warnings: (feeInSource ?? 0) === 0 ? ['FEE_ROUNDED_TO_ZERO'] : [],
    };
  }

  if (!feeGiven) {
    // feeInSource = amount - dest / rate
    const num = BigInt(destinationAmountStored!) * (10n ** BigInt(rs));
    const den = BigInt(rv || 1);
    const base = divideRoundHalfUp(num, den);
    const fee = amountStored! - Number(base);
    if (fee < 0) {
      throw new ValidationError('Fee cannot be negative.');
    }
    if (fee >= amountStored!) {
      throw new ValidationError('Fee must be less than amount.');
    }
    return {
      amountStored: amountStored!,
      destinationAmountStored: destinationAmountStored!,
      feeInSourceStored: fee,
      rateValue: rv,
      rateScale: rs,
      feeEnabled: fee > 0,
      warnings: fee === 0 ? ['FEE_ROUNDED_TO_ZERO'] : [],
    };
  }

  // All four given: recompute rate (§6.5).
  const base = BigInt(amountStored!) - BigInt(feeInSource ?? 0);
  if (base <= 0n) {
    throw new ValidationError('Amount must exceed the fee.');
  }
  const rs2 = computeExchangeRateScale(amountStored!);
  const num = BigInt(destinationAmountStored!) * (10n ** BigInt(rs2));
  const den = base;
  const value = divideRoundHalfUp(num, den);

  return {
    amountStored: amountStored!,
    destinationAmountStored: destinationAmountStored!,
    feeInSourceStored: feeInSource ?? 0,
    rateValue: Number(value),
    rateScale: rs2,
    feeEnabled: (feeInSource ?? 0) > 0,
    warnings: ['RATE_RECOMPUTED'],
  };
}