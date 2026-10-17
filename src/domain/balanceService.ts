import type { FinancialEvent, Wallet } from '../db/types';
import { HistoricalNegativeBalanceError } from '../db/errors';

/**
 * Calculates the balance effect of one financial event on a wallet.
 *
 * 03 §6.13
 */
export function getEventEffectOnWallet(
  event: FinancialEvent,
  walletId: number
): number {
  const isSourceWallet = event.sourceWalletId === walletId;
  const isDestinationWallet = event.destinationWalletId === walletId;

  switch (event.type) {
    case 'INCOME':
      return isSourceWallet ? event.amount : 0;

    case 'EXPENSE':
      return isSourceWallet ? -event.amount : 0;

    case 'TRANSFER':
      if (isSourceWallet) return -event.amount;
      if (isDestinationWallet) return event.destinationAmount ?? 0;
      return 0;

    case 'TRANSFER_FEE':
      return 0;

    case 'DEBT_CREATION':
      if (!isSourceWallet) return 0;
      return event.debtType === 'PAYABLE' ? event.amount : -event.amount;

    case 'DEBT_PAYMENT':
      return isSourceWallet ? -event.amount : 0;

    case 'DEBT_RECEIPT':
      return isSourceWallet ? event.amount : 0;

    case 'RETURN_EXPENSE':
      return isSourceWallet ? event.amount : 0;

    case 'RETURN_INCOME':
      return isSourceWallet ? -event.amount : 0;

    case 'INITIAL_BALANCE':
      return isSourceWallet ? event.amount : 0;

    case 'ADJUSTMENT':
      if (!isSourceWallet) return 0;
      return event.adjustmentDirection === 'INCREASE'
        ? event.amount
        : -event.amount;

    default:
      return 0;
  }
}

/**
 * Sorts events deterministically for running-balance calculation.
 *
 * 03 §6.14
 */
export function sortEventsChronologically(
  events: FinancialEvent[]
): FinancialEvent[] {
  return [...events].sort((a, b) => {
    if (a.type === 'INITIAL_BALANCE' && b.type !== 'INITIAL_BALANCE') {
      return -1;
    }

    if (a.type !== 'INITIAL_BALANCE' && b.type === 'INITIAL_BALANCE') {
      return 1;
    }

    const dateComparison = (a.date ?? '').localeCompare(b.date ?? '');
    if (dateComparison !== 0) return dateComparison;

    const createdAtComparison = a.createdAt - b.createdAt;
    if (createdAtComparison !== 0) return createdAtComparison;

    return a.id - b.id;
  });
}

/**
 * Computes the running balance after each event.
 *
 * 03 §6.13, 03 §6.14
 */
export function computeRunningBalance(
  walletId: number,
  events: FinancialEvent[]
): { event: FinancialEvent; balance: number }[] {
  let balance = 0;

  return sortEventsChronologically(events).map((event) => {
    balance += getEventEffectOnWallet(event, walletId);

    return {
      event,
      balance,
    };
  });
}

/**
 * Validates the complete historical balance of a wallet.
 *
 * 03 §6.15, 03 §6.16, 01 §3.2, 01 §3.3
 *
 * The caller is responsible for fetching data inside runInTransaction.
 */
export function validateHistoricalBalance(
  wallet: Wallet,
  events: FinancialEvent[]
): void {
  if (wallet.allowNegative) {
    return;
  }

  const runningBalances = computeRunningBalance(wallet.id, events);

  for (const { event, balance } of runningBalances) {
    if (balance < 0) {
      const effect = getEventEffectOnWallet(event, wallet.id);
      const requested = Math.abs(effect);
      const available = balance - effect;

      const fmt = (v: number) => (v / 10000).toFixed(2);

      throw new HistoricalNegativeBalanceError(
        `المبلغ المطلوب (${fmt(requested)}) يتجاوز رصيد المحفظة المتاح (${fmt(available)}). لا يمكن التنفيذ.`
      );
    }
  }
}