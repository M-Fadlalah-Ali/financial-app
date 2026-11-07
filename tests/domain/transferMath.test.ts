import { describe, expect, it } from 'vitest';

import { ValidationError } from '../../src/db/errors';
import {
  computeExchangeRateScale,
  parseExchangeRate,
  resolveTransfer,
} from '../../src/domain/transferMath';

describe('computeExchangeRateScale — 03 §6.3', () => {
  it('returns at least 10 for small amounts', () => {
    expect(computeExchangeRateScale(1)).toBeGreaterThanOrEqual(10);
    expect(computeExchangeRateScale(100)).toBe(10);
  });

  it('uses ⌈log10⌉ + 1 for large amounts (ج4 — 03 §6.3)', () => {
    // amountStored = 1_300_000_000 (130,000 LYD × 10^4)
    // log10 ≈ 9.11 → ⌈9.11⌉ = 10 → 10 + 1 = 11 (المثال المرجعي).
    expect(computeExchangeRateScale(1_300_000_000)).toBe(11);

    // amountStored = 10^11 → log10 = 11 → ⌈11⌉ + 1 = 12.
    expect(computeExchangeRateScale(100_000_000_000)).toBe(12);
  });

  it('rejects non-positive amounts', () => {
    expect(() => computeExchangeRateScale(0)).toThrow(ValidationError);
    expect(() => computeExchangeRateScale(-1)).toThrow(ValidationError);
  });
});

describe('parseExchangeRate — 03 §6.2', () => {
  it('parses an integer rate', () => {
    expect(parseExchangeRate(13000)).toEqual({ value: 13000, scale: 0 });
  });

  it('parses a decimal rate and trims trailing zeros', () => {
    expect(parseExchangeRate('13.500')).toEqual({ value: 135, scale: 1 });
  });

  it('parses a rate with many decimals', () => {
    expect(parseExchangeRate('13684.21')).toEqual({
      value: 1368421,
      scale: 2,
    });
  });

  it('rejects a zero rate', () => {
    expect(() => parseExchangeRate('0')).toThrow(ValidationError);
  });

  it('rejects a negative rate', () => {
    expect(() => parseExchangeRate('-1')).toThrow(ValidationError);
  });

  it('rejects a non-numeric string', () => {
    expect(() => parseExchangeRate('abc')).toThrow(ValidationError);
  });
});

describe('resolveTransfer — same currency — 01 §6.4', () => {
  it('without fee: resolves with a single amount', () => {
    const r = resolveTransfer({
      sameCurrency: true,
      feeEnabled: false,
      amountStored: 10000,
    });
    expect(r.amountStored).toBe(10000);
    expect(r.destinationAmountStored).toBe(10000);
    expect(r.feeInSourceStored).toBe(0);
    expect(r.feeEnabled).toBe(false);
  });

  it('without fee: resolves with destinationAmount only', () => {
    const r = resolveTransfer({
      sameCurrency: true,
      feeEnabled: false,
      destinationAmountStored: 5000,
    });
    expect(r.amountStored).toBe(5000);
    expect(r.destinationAmountStored).toBe(5000);
  });

  it('without fee: rejects when no amount is provided', () => {
    expect(() =>
      resolveTransfer({ sameCurrency: true, feeEnabled: false }),
    ).toThrow(ValidationError);
  });

  it('with fee: resolves amount and dest when fee is computed', () => {
    const r = resolveTransfer({
      sameCurrency: true,
      feeEnabled: true,
      amountStored: 10000,
      destinationAmountStored: 9500,
    });
    expect(r.feeInSourceStored).toBe(500);
    expect(r.feeEnabled).toBe(true);
  });

  it('with fee: rejects when fee >= amount', () => {
    expect(() =>
      resolveTransfer({
        sameCurrency: true,
        feeEnabled: true,
        amountStored: 10000,
        destinationAmountStored: 0,
      }),
    ).toThrow(ValidationError);
  });

  it('with fee: enters fee-less path when fee is computed to 0', () => {
    const r = resolveTransfer({
      sameCurrency: true,
      feeEnabled: true,
      amountStored: 10000,
      destinationAmountStored: 10000,
    });
    expect(r.feeEnabled).toBe(false);
    expect(r.feeInSourceStored).toBe(0);
    expect(r.warnings).toContain('FEE_ROUNDED_TO_ZERO');
  });
});

describe('resolveTransfer — different currencies, no fee — 01 §6.4', () => {
  it('computes rate when amount and destination are given', () => {
    // 100 USD (amount stored 1_000_000) → 1,300,000 LYD (dest stored 13_000_000_000)
    const r = resolveTransfer({
      sameCurrency: false,
      feeEnabled: false,
      amountStored: 1_000_000,
      destinationAmountStored: 13_000_000_000,
    });
    // rate = destination / amount ≈ 13000
    const effectiveRate = r.rateValue / 10 ** r.rateScale;
    expect(effectiveRate).toBeCloseTo(13000, 0);
  });

  it('computes destination when amount and rate are given', () => {
    const r = resolveTransfer({
      sameCurrency: false,
      feeEnabled: false,
      amountStored: 1_000_000,
      rateValue: 13000,
      rateScale: 0,
    });
    // amount × rate = 1_000_000 × 13000 = 13_000_000_000 (in destination stored units).
    expect(r.destinationAmountStored).toBe(13_000_000_000);
  });

  it('computes amount when destination and rate are given', () => {
    const r = resolveTransfer({
      sameCurrency: false,
      feeEnabled: false,
      destinationAmountStored: 13_000_000_000,
      rateValue: 13000,
      rateScale: 0,
    });
    // destination / rate = 13_000_000_000 / 13000 = 1_000_000.
    expect(r.amountStored).toBe(1_000_000);
  });

  it('rejects when fewer than 2 fields are given', () => {
    expect(() =>
      resolveTransfer({
        sameCurrency: false,
        feeEnabled: false,
        amountStored: 100,
      }),
    ).toThrow(ValidationError);
  });

  it('recomputes rate when all three fields are given', () => {
    const r = resolveTransfer({
      sameCurrency: false,
      feeEnabled: false,
      amountStored: 1_000_000,
      destinationAmountStored: 13_000_000_000,
      rateValue: 99,
      rateScale: 0,
    });
    expect(r.warnings).toContain('RATE_RECOMPUTED');
    // Recomputed rate should be ~13000, not 99.
    const effective = r.rateValue / 10 ** r.rateScale;
    expect(effective).toBeGreaterThan(1000);
  });
});

describe('resolveTransfer — different currencies, fee enabled — 01 §6.4', () => {
  it('example 1: fee in source currency', () => {
    // 10 USD (stored 100_000) → 130,000 LYD (stored 1_300_000_000)
    // fee = 0.5 USD (stored 5000)
    const r = resolveTransfer({
      sameCurrency: false,
      feeEnabled: true,
      amountStored: 100_000,
      destinationAmountStored: 1_300_000_000,
      feeStored: 5000,
      feeCurrency: 'source',
    });
    // rate = destination / (amount - fee) = 1_300_000_000 / 95_000 ≈ 13684.21
    const effective = r.rateValue / 10 ** r.rateScale;
    expect(effective).toBeGreaterThan(13000);
    expect(effective).toBeLessThan(14000);
    expect(r.feeInSourceStored).toBe(5000);
    expect(r.feeEnabled).toBe(true);
  });

  it('example 2: fee in destination currency, normalized to source', () => {
    // 10 USD (stored 100_000) → 130,000 LYD (stored 1_300_000_000)
    // fee = 5000 LYD (stored 50_000_000) in destination
    // rate = 13000 (assume)
    const r = resolveTransfer({
      sameCurrency: false,
      feeEnabled: true,
      amountStored: 100_000,
      destinationAmountStored: 1_300_000_000,
      feeStored: 50_000_000,
      feeCurrency: 'destination',
      rateValue: 13000,
      rateScale: 0,
    });
    // feeInSource = feeInDest / rate = 50_000_000 / 13000 ≈ 3846 stored ≈ 0.385 USD
    expect(r.feeInSourceStored).toBeGreaterThan(0);
    expect(r.feeInSourceStored).toBeLessThan(10_000);
    expect(r.feeEnabled).toBe(true);
  });

  it('rejects when fewer than 3 of 4 fields are given', () => {
    expect(() =>
      resolveTransfer({
        sameCurrency: false,
        feeEnabled: true,
        amountStored: 100,
        destinationAmountStored: 200,
      }),
    ).toThrow(ValidationError);
  });

  it('recomputes rate when all four fields are given', () => {
    const r = resolveTransfer({
      sameCurrency: false,
      feeEnabled: true,
      amountStored: 100_000,
      destinationAmountStored: 1_300_000_000,
      rateValue: 999999,
      rateScale: 0,
      feeStored: 5000,
      feeCurrency: 'source',
    });
    expect(r.warnings).toContain('RATE_RECOMPUTED');
  });

  it('marks fee-less when fee resolves to zero (same currency shortcut)', () => {
    // Same currency, fee enabled, but amount === destination.
    // This forces the fee to resolve to 0.
    const r = resolveTransfer({
      sameCurrency: true,
      feeEnabled: true,
      amountStored: 100_000,
      destinationAmountStored: 100_000,
    });
    expect(r.feeEnabled).toBe(false);
    expect(r.warnings).toContain('FEE_ROUNDED_TO_ZERO');
  });

  it('example 2 (ج5 — 01 §6.4): fee in destination without an explicit rate derives the rate', () => {
    // 10 USD صادر، 130,000 ليرة مستلمة، 5,000 ليرة رسوم بعملة
    // الهدف، بلا سعر مُدخل.
    // المعادلة الموحدة: rate = (dest + feeDest) / amount
    //                 = (1_300_000_000 + 50_000_000) / 100_000 = 13_500
    const r = resolveTransfer({
      sameCurrency: false,
      feeEnabled: true,
      amountStored: 100_000,
      destinationAmountStored: 1_300_000_000,
      feeStored: 50_000_000,
      feeCurrency: 'destination',
    });
    const rate = r.rateValue / 10 ** r.rateScale;
    expect(rate).toBeCloseTo(13500, 0);
    // feeInSource = 50_000_000 / 13_500 ≈ 3703.7 → 3704 (≈ 0.37 USD).
    expect(r.feeInSourceStored).toBe(3704);
    expect(r.feeEnabled).toBe(true);
  });

  it('ج5: fee in destination without rate and without destination amount is still rejected', () => {
    expect(() =>
      resolveTransfer({
        sameCurrency: false,
        feeEnabled: true,
        amountStored: 100_000,
        feeStored: 50_000_000,
        feeCurrency: 'destination',
      }),
    ).toThrow(ValidationError);
  });
});