import { describe, expect, it } from 'vitest';

import {
  MAX_SAFE_STORED_AMOUNT,
  roundMinorUnits,
  roundStoredToDisplay,
  toDisplayAmount,
  toStoredAmount
} from '../../src/domain/mathService';

describe('moneyMath', () => {
  // 01 — 03 §6.1
  it('stores 100.50 as 1005000', () => {
    expect(toStoredAmount(100.50)).toBe(1005000);
  });

  // 02 — 03 §6.1
  it('stores 12581.44 as 125814400', () => {
    expect(toStoredAmount(12581.44)).toBe(
      125814400
    );
  });

  // 03 — 03 §6.1، 03 §6.11
  it('silently rounds more than 4 decimal places', () => {
    expect(toStoredAmount(12581.44444)).toBe(
      125814444
    );
  });

  // 04 — 03 §6.11
  it('rounds positive half toward +∞', () => {
    expect(roundMinorUnits(10.5)).toBe(11);
  });

  // 05 — 03 §6.11
  it('rounds negative half toward +∞', () => {
    expect(roundMinorUnits(-10.5)).toBe(-10);
  });

  // 06 — 03 §6.1، 03 §6.11
  it('rounds 0.00005 to one storage unit', () => {
    expect(toStoredAmount(0.00005)).toBe(1);
  });

  // 07 — 03 §6.1، 03 §6.11
  it('rounds 0.00004 to zero storage units', () => {
    expect(toStoredAmount(0.00004)).toBe(0);
  });

  // 08 — 03 §6.1، 03 §6.11
  it('rounds positive input beyond four decimals', () => {
    expect(toStoredAmount(1.23456)).toBe(12346);
  });

  // 09 — 03 §6.1، 03 §6.11
  it('rounds negative input beyond four decimals', () => {
    expect(toStoredAmount(-1.23456)).toBe(-12346);
  });

  // 10 — 03 §6.1
  it('handles a very large amount within the safe storage range', () => {
    expect(
      toStoredAmount(123456789.1234)
    ).toBe(1234567891234);
  });

  // 11 — 03 §6.1، 03 §6.11
  it('rounds a negative amount to four stored decimals', () => {
    expect(
      toStoredAmount(-12581.44444)
    ).toBe(-125814444);
  });

  // 12 — 03 §6.1
  it('converts stored amount to display amount', () => {
    expect(
      toDisplayAmount(1005000)
    ).toBe(100.5);
  });

  // 13 — 03 §6.1، 03 §6.11
  it('rounds stored amount to zero display decimals', () => {
    expect(
      roundStoredToDisplay(
        125814444,
        0
      )
    ).toBe(12581);
  });

  // 14 — 03 §6.1، 03 §6.11
  it('rounds stored amount to two display decimals', () => {
    expect(
      roundStoredToDisplay(
        125814444,
        2
      )
    ).toBe(12581.44);
  });

  // 15 — 03 §6.1، 03 §6.11
  it('rounds positive display half upward', () => {
    expect(
      roundStoredToDisplay(
        125815000,
        0
      )
    ).toBe(12582);
  });

  // 16 — 03 §6.11
  it('rounds negative display half toward +∞', () => {
    expect(
      roundStoredToDisplay(
        -105000,
        0
      )
    ).toBe(-10);
  });

  // 17 — 03 §6.1، 03 §6.11
  it('rounds 12.3456 to zero display decimals', () => {
    expect(
      roundStoredToDisplay(
        123456,
        0
      )
    ).toBe(12);
  });

  // 18 — 03 §6.1، 03 §6.11
  it('rounds 12.3456 to three display decimals', () => {
    expect(
      roundStoredToDisplay(
        123456,
        3
      )
    ).toBe(12.346);
  });

  // 19 — 03 §6.1، 03 §6.11
  it('accepts decimal strings in toStoredAmount', () => {
    expect(
      toStoredAmount('12581.44444')
    ).toBe(125814444);
  });

  // 20 — 03 §6.1
  it('accepts negative decimal strings', () => {
    expect(
      toStoredAmount('-10.5')
    ).toBe(-105000);
  });

  // 21 — 03 §6.1، 03 §6.11
  it('rounds an exact positive storage half upward', () => {
    expect(
      toStoredAmount('1.23445')
    ).toBe(12345);
  });

  // 22 — 03 §6.1، 03 §6.11
  it('rounds an exact negative storage half toward +∞', () => {
    expect(
      toStoredAmount('-1.23445')
    ).toBe(-12344);
  });

  // 23 — 03 §6.1
  it('stores an integer amount without changing its value', () => {
    expect(
      toStoredAmount('500')
    ).toBe(5000000);
  });

  // 24 — 03 §6.1
  it('stores zero as zero', () => {
    expect(
      toStoredAmount('0')
    ).toBe(0);
  });

  // 25 — 03 §6.1
  it('does not invent precision beyond stored precision', () => {
    expect(
      roundStoredToDisplay(
        123456,
        5
      )
    ).toBe(12.3456);
  });

  // 26 — 03 §6.1
  it('accepts the exact maximum safe stored amount', () => {
    expect(
      toStoredAmount(
        '900719925474.0991'
      )
    ).toBe(MAX_SAFE_STORED_AMOUNT);
  });

  // 27 — 03 §6.1
  it('rejects an amount one stored unit above the safe limit', () => {
    expect(() =>
      toStoredAmount(
        '900719925474.0992'
      )
    ).toThrow(
      'المبلغ يتجاوز الحد الآمن للتخزين الدقيق.'
    );
  });

  // 28 — 03 §6.1
  it('rejects a negative amount beyond the safe limit', () => {
    expect(() =>
      toStoredAmount(
        '-900719925474.0992'
      )
    ).toThrow(
      'المبلغ يتجاوز الحد الآمن للتخزين الدقيق.'
    );
  });
});
