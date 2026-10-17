import { describe, expect, it } from 'vitest';

import {
  getEventEffectOnWallet,
  sortEventsChronologically,
  computeRunningBalance,
  validateHistoricalBalance,
} from '../../src/domain/balanceService';

import { HistoricalNegativeBalanceError } from '../../src/db/errors';
import type { FinancialEvent, Wallet } from '../../src/db/types';

const DATE = '2026-10-08';

const makeEvent = (
  overrides: Partial<FinancialEvent> = {},
): FinancialEvent =>
  ({
    id: 1,
    type: 'INCOME',
    sourceWalletId: 1,
    destinationWalletId: undefined,
    amount: 100,
    destinationAmount: undefined,
    exchangeRateValue: undefined,
    exchangeRateScale: undefined,
    date: DATE,
    categoryId: undefined,
    notes: undefined,
    relatedEventId: undefined,
    debtId: undefined,
    eventGroupId: undefined,
    debtType: undefined,
    adjustmentDirection: undefined,
    adjustmentNote: undefined,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  }) as FinancialEvent;

const makeWallet = (
  overrides: Partial<Wallet> = {},
): Wallet =>
  ({
    id: 1,
    name: 'Wallet',
    currencyId: 1,
    allowNegative: false,
    isArchived: false,
    sortOrder: 0,
    notes: undefined,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  }) as Wallet;

describe('getEventEffectOnWallet', () => {
  it('INCOME adds amount — 03 §6.13', () => {
    const event = makeEvent({
      type: 'INCOME',
      amount: 100,
    });

    expect(getEventEffectOnWallet(event, 1)).toBe(100);
  });

  it('EXPENSE subtracts amount — 03 §6.13; 01 §3.2', () => {
    const event = makeEvent({
      type: 'EXPENSE',
      amount: 100,
    });

    expect(getEventEffectOnWallet(event, 1)).toBe(-100);
  });

  it('TRANSFER subtracts amount from source and adds destinationAmount to target — 03 §6.13', () => {
    const event = makeEvent({
      type: 'TRANSFER',
      sourceWalletId: 1,
      destinationWalletId: 2,
      amount: 100,
      destinationAmount: 90,
    });

    expect(getEventEffectOnWallet(event, 1)).toBe(-100);
    expect(getEventEffectOnWallet(event, 2)).toBe(90);
  });

  it('TRANSFER_FEE has zero wallet effect — 03 §6.13', () => {
    const event = makeEvent({
      type: 'TRANSFER_FEE',
      amount: 10,
    });

    expect(getEventEffectOnWallet(event, 1)).toBe(0);
  });

  it('DEBT_CREATION PAYABLE adds amount — 03 §6.13', () => {
    const event = makeEvent({
      type: 'DEBT_CREATION',
      debtType: 'PAYABLE',
      amount: 100,
    });

    expect(getEventEffectOnWallet(event, 1)).toBe(100);
  });

  it('DEBT_CREATION RECEIVABLE subtracts amount — 03 §6.13', () => {
    const event = makeEvent({
      type: 'DEBT_CREATION',
      debtType: 'RECEIVABLE',
      amount: 100,
    });

    expect(getEventEffectOnWallet(event, 1)).toBe(-100);
  });

  it('DEBT_PAYMENT subtracts amount — 03 §6.13; 01 §3.2', () => {
    const event = makeEvent({
      type: 'DEBT_PAYMENT',
      amount: 100,
    });

    expect(getEventEffectOnWallet(event, 1)).toBe(-100);
  });

  it('DEBT_RECEIPT adds amount — 03 §6.13', () => {
    const event = makeEvent({
      type: 'DEBT_RECEIPT',
      amount: 100,
    });

    expect(getEventEffectOnWallet(event, 1)).toBe(100);
  });

  it('RETURN_EXPENSE adds amount — 03 §6.13', () => {
    const event = makeEvent({
      type: 'RETURN_EXPENSE',
      amount: 100,
    });

    expect(getEventEffectOnWallet(event, 1)).toBe(100);
  });

  it('RETURN_INCOME subtracts amount — 03 §6.13; 01 §3.2', () => {
    const event = makeEvent({
      type: 'RETURN_INCOME',
      amount: 100,
    });

    expect(getEventEffectOnWallet(event, 1)).toBe(-100);
  });

  it('INITIAL_BALANCE adds amount — 03 §6.13', () => {
    const event = makeEvent({
      type: 'INITIAL_BALANCE',
      amount: 100,
    });

    expect(getEventEffectOnWallet(event, 1)).toBe(100);
  });

  it('ADJUSTMENT INCREASE adds amount — 03 §6.13', () => {
    const event = makeEvent({
      type: 'ADJUSTMENT',
      adjustmentDirection: 'INCREASE',
      amount: 100,
    });

    expect(getEventEffectOnWallet(event, 1)).toBe(100);
  });

  it('ADJUSTMENT DECREASE subtracts amount — 03 §6.13; 01 §3.2', () => {
    const event = makeEvent({
      type: 'ADJUSTMENT',
      adjustmentDirection: 'DECREASE',
      amount: 100,
    });

    expect(getEventEffectOnWallet(event, 1)).toBe(-100);
  });

  it('returns zero when the wallet does not belong to the event — 03 §6.13', () => {
    const event = makeEvent({
      type: 'INCOME',
      sourceWalletId: 1,
      amount: 100,
    });

    expect(getEventEffectOnWallet(event, 2)).toBe(0);
  });
});

describe('sortEventsChronologically', () => {
  it('places INITIAL_BALANCE first even when it is last in the original array — 03 §6.14', () => {
    const initialBalance = makeEvent({
      id: 3,
      type: 'INITIAL_BALANCE',
      date: undefined,
      createdAt: 30,
    });

    const expense = makeEvent({
      id: 1,
      type: 'EXPENSE',
      date: DATE,
      createdAt: 10,
    });

    const income = makeEvent({
      id: 2,
      type: 'INCOME',
      date: '2026-10-09',
      createdAt: 20,
    });

    const result = sortEventsChronologically([
      expense,
      income,
      initialBalance,
    ]);

    expect(result.map((event) => event.type)).toEqual([
      'INITIAL_BALANCE',
      'EXPENSE',
      'INCOME',
    ]);
  });

  it('sorts by date ascending — 03 §6.14', () => {
    const later = makeEvent({
      id: 1,
      type: 'INCOME',
      date: '2026-10-09',
      createdAt: 10,
    });

    const earlier = makeEvent({
      id: 2,
      type: 'EXPENSE',
      date: '2026-10-08',
      createdAt: 20,
    });

    const result = sortEventsChronologically([later, earlier]);

    expect(result.map((event) => event.id)).toEqual([2, 1]);
  });

  it('sorts by createdAt when dates are equal — 03 §6.14', () => {
    const laterCreated = makeEvent({
      id: 1,
      type: 'INCOME',
      date: DATE,
      createdAt: 20,
    });

    const earlierCreated = makeEvent({
      id: 2,
      type: 'EXPENSE',
      date: DATE,
      createdAt: 10,
    });

    const result = sortEventsChronologically([
      laterCreated,
      earlierCreated,
    ]);

    expect(result.map((event) => event.id)).toEqual([2, 1]);
  });

  it('sorts by id when date and createdAt are equal — 03 §6.14', () => {
    const higherId = makeEvent({
      id: 20,
      type: 'INCOME',
      date: DATE,
      createdAt: 10,
    });

    const lowerId = makeEvent({
      id: 10,
      type: 'EXPENSE',
      date: DATE,
      createdAt: 10,
    });

    const result = sortEventsChronologically([higherId, lowerId]);

    expect(result.map((event) => event.id)).toEqual([10, 20]);
  });

  it('does not mutate the original array — 03 §6.14', () => {
    const events = [
      makeEvent({
        id: 2,
        type: 'EXPENSE',
        date: '2026-10-09',
        createdAt: 20,
      }),
      makeEvent({
        id: 1,
        type: 'INITIAL_BALANCE',
        date: undefined,
        createdAt: 10,
      }),
    ];

    const original = [...events];

    const result = sortEventsChronologically(events);

    expect(events).toEqual(original);
    expect(result).not.toBe(events);
  });
});

describe('computeRunningBalance', () => {
  it('returns an empty array for an empty event list — 03 §6.13', () => {
    expect(computeRunningBalance(1, [])).toEqual([]);
  });

  it('starts from zero and applies the single event effect — 03 §6.13', () => {
    const events = [
      makeEvent({
        id: 1,
        type: 'INCOME',
        amount: 100,
      }),
    ];

    expect(computeRunningBalance(1, events)).toEqual([
      {
        event: events[0],
        balance: 100,
      },
    ]);
  });

  it('accumulates three event effects correctly — 03 §6.13', () => {
    const events = [
      makeEvent({
        id: 1,
        type: 'INCOME',
        amount: 100,
        date: '2026-10-08',
        createdAt: 1,
      }),
      makeEvent({
        id: 2,
        type: 'EXPENSE',
        amount: 30,
        date: '2026-10-08',
        createdAt: 2,
      }),
      makeEvent({
        id: 3,
        type: 'INCOME',
        amount: 20,
        date: '2026-10-09',
        createdAt: 3,
      }),
    ];

    expect(
      computeRunningBalance(1, events).map((item) => item.balance),
    ).toEqual([100, 70, 90]);
  });

  it('always starts the running balance from zero — 03 §6.13', () => {
    const events = [
      makeEvent({
        id: 1,
        type: 'EXPENSE',
        amount: 30,
      }),
    ];

    expect(computeRunningBalance(1, events)[0].balance).toBe(-30);
  });
});

describe('validateHistoricalBalance', () => {
  it('allows a negative historical balance when allowNegative is true — 01 §3.2; 03 §6.15', () => {
    const wallet = makeWallet({
      allowNegative: true,
    });

    const events = [
      makeEvent({
        id: 1,
        type: 'INITIAL_BALANCE',
        amount: 100,
        date: undefined,
      }),
      makeEvent({
        id: 2,
        type: 'EXPENSE',
        amount: 300,
        date: DATE,
        createdAt: 2,
      }),
    ];

    expect(() => validateHistoricalBalance(wallet, events)).not.toThrow();
  });

  it('allows all non-negative historical balances when allowNegative is false — 01 §3.2; 03 §6.15', () => {
    const wallet = makeWallet({
      allowNegative: false,
    });

    const events = [
      makeEvent({
        id: 1,
        type: 'INITIAL_BALANCE',
        amount: 500,
        date: undefined,
      }),
      makeEvent({
        id: 2,
        type: 'EXPENSE',
        amount: 100,
        date: DATE,
        createdAt: 2,
      }),
      makeEvent({
        id: 3,
        type: 'EXPENSE',
        amount: 100,
        date: DATE,
        createdAt: 3,
      }),
    ];

    expect(() => validateHistoricalBalance(wallet, events)).not.toThrow();
  });

  it('throws HistoricalNegativeBalanceError when a negative balance appears in the middle — 01 §3.2; 03 §6.15', () => {
    const wallet = makeWallet({
      allowNegative: false,
    });

    const events = [
      makeEvent({
        id: 1,
        type: 'INITIAL_BALANCE',
        amount: 500,
        date: undefined,
      }),
      makeEvent({
        id: 2,
        type: 'EXPENSE',
        amount: 600,
        date: DATE,
        createdAt: 2,
      }),
      makeEvent({
        id: 3,
        type: 'INCOME',
        amount: 200,
        date: DATE,
        createdAt: 3,
      }),
    ];

    expect(() => validateHistoricalBalance(wallet, events)).toThrow(
      HistoricalNegativeBalanceError,
    );
  });

  it('does not mutate the wallet or events — 03 §6.15', () => {
    const wallet = makeWallet({
      allowNegative: false,
    });

    const events = [
      makeEvent({
        id: 1,
        type: 'INITIAL_BALANCE',
        amount: 500,
        date: undefined,
      }),
      makeEvent({
        id: 2,
        type: 'EXPENSE',
        amount: 100,
        date: DATE,
        createdAt: 2,
      }),
    ];

    const walletBefore = structuredClone(wallet);
    const eventsBefore = structuredClone(events);

    validateHistoricalBalance(wallet, events);

    expect(wallet).toEqual(walletBefore);
    expect(events).toEqual(eventsBefore);
  });
});