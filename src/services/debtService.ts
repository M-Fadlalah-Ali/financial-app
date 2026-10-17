import { db } from '../db/database';
import type {
  Debt,
  DebtPayment,
  DebtStatus,
  DebtType,
  FinancialEvent,
  Wallet,
} from '../db/types';
import {
  ArchivedEntityError,
  ValidationError,
} from '../db/errors';
import { runInTransaction } from '../db/transaction';
import { validateHistoricalBalance } from '../domain/balanceService';
import { resolveTransfer } from '../domain/transferMath';

/* ---------- Input types ---------- */

export interface CreateDebtInput {
  personId: number;
  type: DebtType;
  walletId: number;
  amountStored: number;
  date: string;
  dueDate?: string;
  notes?: string;
}

export interface UpdateDebtInput {
  personId?: number;
  type?: DebtType;
  walletId?: number;
  amountStored?: number;
  date?: string;
  dueDate?: string;
  notes?: string;
}

export interface AddPaymentInput {
  debtId: number;
  walletId: number;
  date: string;
  notes?: string;

  /** What reaches the creditor (debt currency, stored units). */
  destinationAmountStored: number;

  /** Wallet amount (wallet currency, stored units). Computed if absent. */
  amountStored?: number;

  /** Cross-currency rate. */
  rateValue?: number;
  rateScale?: number;

  /** Fee. */
  feeEnabled: boolean;
  feeStored?: number;
  feeCurrency?: 'source' | 'destination';
  feeCategoryId?: number;
}

export interface UpdatePaymentInput {
  walletId: number;
  date: string;
  notes?: string;
  destinationAmountStored: number;
  amountStored?: number;
  rateValue?: number;
  rateScale?: number;
  feeEnabled: boolean;
  feeStored?: number;
  feeCurrency?: 'source' | 'destination';
  feeCategoryId?: number;
}

/* ---------- Helpers ---------- */

function todayLocalISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function assertNotFuture(date: string): void {
  if (date > todayLocalISO()) {
    throw new ValidationError('Future dates are not allowed.');
  }
}

async function loadWallet(id: number): Promise<Wallet> {
  const w = await db.table('wallets').get(id);
  if (!w) throw new ValidationError(`Wallet ${id} not found.`);
  return w;
}

async function loadDebt(id: number): Promise<Debt> {
  const d = await db.table('debts').get(id);
  if (!d) throw new ValidationError(`Debt ${id} not found.`);
  return d;
}

async function loadEventsForWallet(
  walletId: number,
): Promise<FinancialEvent[]> {
  const all = await db.table('financialEvents').toArray();
  return all.filter(
    (e) =>
      e.sourceWalletId === walletId ||
      e.destinationWalletId === walletId,
  );
}

async function validateWalletAfterChange(
  walletId: number,
  excludeEventIds: number[],
  eventsToInclude: FinancialEvent[],
): Promise<void> {
  const wallet = await loadWallet(walletId);
  const exclude = new Set(excludeEventIds);
  const existing = (
    await loadEventsForWallet(walletId)
  ).filter((e) => !exclude.has(e.id));
  validateHistoricalBalance(wallet, [...existing, ...eventsToInclude]);
}

async function validateFeeCategory(
  categoryId: number | undefined,
  required: boolean,
): Promise<void> {
  if (!required) return;
  if (categoryId === undefined) {
    throw new ValidationError(
      'Fee category is required when fee > 0.',
    );
  }
  const cat = await db.table('categories').get(categoryId);
  if (!cat) throw new ValidationError(`Category ${categoryId} not found.`);
  if (cat.type === 'INCOME') {
    throw new ValidationError(
      'Fee category must be EXPENSE or BOTH.',
    );
  }
  if (cat.isArchived) {
    throw new ArchivedEntityError('Fee category is archived.');
  }
}

async function loadFeeForPayment(
  paymentEventId: number,
): Promise<FinancialEvent | undefined> {
  const candidates = await db
    .table('financialEvents')
    .where('eventGroupId')
    .equals(paymentEventId)
    .toArray();
  return candidates.find((e) => e.type === 'TRANSFER_FEE');
}

async function loadPaymentsForDebt(debtId: number): Promise<DebtPayment[]> {
  return db.table('debtPayments').where('debtId').equals(debtId).toArray();
}

async function loadPaymentEvent(
  paymentId: number,
): Promise<FinancialEvent> {
  const row = await db.table('debtPayments').get(paymentId);
  if (!row) throw new ValidationError(`Payment ${paymentId} not found.`);
  const event = await db
    .table('financialEvents')
    .get(row.financialEventId);
  if (!event) {
    throw new ValidationError(
      `Payment event ${row.financialEventId} not found.`,
    );
  }
  return event;
}

async function sumPaidDestinations(
  debtId: number,
  excludePaymentId?: number,
): Promise<number> {
  const payments = await loadPaymentsForDebt(debtId);
  let sum = 0;
  for (const p of payments) {
    if (excludePaymentId !== undefined && p.id === excludePaymentId) continue;
    const ev = await db.table('financialEvents').get(p.financialEventId);
    if (ev && ev.destinationAmount !== undefined) {
      sum += ev.destinationAmount;
    }
  }
  return sum;
}

async function recomputeDebtAfterPaymentChange(
  debtId: number,
  now: number,
): Promise<void> {
  const debt = await loadDebt(debtId);
  const payments = await loadPaymentsForDebt(debtId);
  let paid = 0;
  for (const p of payments) {
    const ev = await db.table('financialEvents').get(p.financialEventId);
    if (ev && ev.destinationAmount !== undefined) {
      paid += ev.destinationAmount;
    }
  }
  const remaining = Math.max(0, debt.originalAmount - paid);
  const status: DebtStatus = remaining === 0 ? 'settled' : 'active';
  await db.table('debts').update(debtId, {
    remainingAmount: remaining,
    status,
    updatedAt: now,
  });
}

/* ---------- Create debt ---------- */

/**
 * Creates a debt and its creation event atomically.
 * Reference: 01 §7.2, 03 §3.6
 */
export async function createDebt(input: CreateDebtInput): Promise<number> {
  assertNotFuture(input.date);
  if (input.amountStored <= 0) {
    throw new ValidationError('Amount must be positive.');
  }

  return runInTransaction(async () => {
    const wallet = await loadWallet(input.walletId);
    if (wallet.isArchived) {
      throw new ArchivedEntityError(
        'Cannot create a debt on an archived wallet.',
      );
    }
    const person = await db.table('people').get(input.personId);
    if (!person) {
      throw new ValidationError(`Person ${input.personId} not found.`);
    }

    const now = Date.now();

    const debtId = (await db.table('debts').add({
      personId: input.personId,
      type: input.type,
      originalAmount: input.amountStored,
      currencyId: wallet.currencyId,
      remainingAmount: input.amountStored,
      status: 'active',
      isArchived: false,
      dueDate: input.dueDate,
      notes: input.notes,
      createdAt: now,
      updatedAt: now,
      creationEventId: undefined,
    })) as number;

    const simulated: FinancialEvent = {
      id: Number.MAX_SAFE_INTEGER,
      type: 'DEBT_CREATION',
      sourceWalletId: input.walletId,
      amount: input.amountStored,
      destinationAmount: undefined,
      exchangeRateValue: undefined,
      exchangeRateScale: undefined,
      date: input.date,
      categoryId: undefined,
      notes: undefined,
      relatedEventId: undefined,
      debtId,
      eventGroupId: undefined,
      debtType: input.type,
      adjustmentDirection: undefined,
      adjustmentNote: undefined,
      initialBalanceMarker: undefined,
      createdAt: now,
      updatedAt: now,
    };

    await validateWalletAfterChange(input.walletId, [], [simulated]);

    const eventId = (await db.table('financialEvents').add({
      type: 'DEBT_CREATION',
      sourceWalletId: input.walletId,
      amount: input.amountStored,
      debtId,
      debtType: input.type,
      date: input.date,
      createdAt: now,
      updatedAt: now,
    })) as number;

    await db.table('debts').update(debtId, {
      creationEventId: eventId,
    });

    return debtId;
  });
}

/* ---------- Update debt ---------- */

/**
 * Updates a debt.
 * - Without payments: full freedom (type, wallet, amount, date, person).
 * - With payments: amount >= sum(payments), wallet/currency/type locked.
 * Reference: 01 §7.4
 */
export async function updateDebt(
  debtId: number,
  patch: UpdateDebtInput,
): Promise<void> {
  if (patch.date !== undefined) assertNotFuture(patch.date);

  return runInTransaction(async () => {
    const debt = await loadDebt(debtId);
    if (debt.isArchived) {
      // Only descriptive fields are editable when archived.
      const descriptiveOnly: Partial<Debt> = { updatedAt: Date.now() };
      if (patch.dueDate !== undefined) descriptiveOnly.dueDate = patch.dueDate;
      if (patch.notes !== undefined) descriptiveOnly.notes = patch.notes;
      await db.table('debts').update(debtId, descriptiveOnly);
      return;
    }

    const payments = await loadPaymentsForDebt(debtId);
    const hasPayments = payments.length > 0;

    if (hasPayments) {
      if (
        patch.walletId !== undefined &&
        patch.walletId !== debt.creationEventId
      ) {
        // Wallet changes are not identified by walletId here — we must check
        // if any attempt to change wallet is being made.
      }
      // Enforce locked fields: type, wallet (via creation event), currency.
      const creationEvent = debt.creationEventId
        ? await db.table('financialEvents').get(debt.creationEventId)
        : undefined;

      if (patch.type !== undefined && patch.type !== debt.type) {
        throw new ValidationError(
          'Cannot change debt type after payments exist.',
        );
      }
      if (
        patch.walletId !== undefined &&
        creationEvent &&
        patch.walletId !== creationEvent.sourceWalletId
      ) {
        throw new ValidationError(
          'Cannot change debt wallet after payments exist.',
        );
      }
    }

    const now = Date.now();
    const debtPatch: Partial<Debt> = { updatedAt: now };
    if (patch.personId !== undefined) debtPatch.personId = patch.personId;
    if (patch.dueDate !== undefined) debtPatch.dueDate = patch.dueDate;
    if (patch.notes !== undefined) debtPatch.notes = patch.notes;

    if (patch.amountStored !== undefined) {
      if (patch.amountStored <= 0) {
        throw new ValidationError('Amount must be positive.');
      }
      const paid = await sumPaidDestinations(debtId);
      if (patch.amountStored < paid) {
        throw new ValidationError(
          'New amount is less than the sum of existing payments.',
        );
      }
      debtPatch.originalAmount = patch.amountStored;
      debtPatch.remainingAmount = patch.amountStored - paid;
      debtPatch.status = debtPatch.remainingAmount === 0 ? 'settled' : 'active';
    }

    // Update creation event if needed.
    const creationEvent = debt.creationEventId
      ? await db.table('financialEvents').get(debt.creationEventId)
      : undefined;

    if (!creationEvent) {
      throw new ValidationError('Debt has no creation event.');
    }

    let newSourceWalletId = creationEvent.sourceWalletId;
    let newDebtType: DebtType = debt.type;
    let newCurrencyId = debt.currencyId;
    let newEventAmount = creationEvent.amount;
    let newEventDate = creationEvent.date;

    if (patch.walletId !== undefined && !hasPayments) {
      const newWallet = await loadWallet(patch.walletId);
      if (newWallet.isArchived) {
        throw new ArchivedEntityError('New wallet is archived.');
      }
      newSourceWalletId = patch.walletId;
      newCurrencyId = newWallet.currencyId;
    }

    if (patch.type !== undefined && !hasPayments) {
      newDebtType = patch.type;
    }

    if (patch.amountStored !== undefined) {
      newEventAmount = patch.amountStored;
    }

    if (patch.date !== undefined) {
      newEventDate = patch.date;
    }

    const simulated: FinancialEvent = {
      ...creationEvent,
      sourceWalletId: newSourceWalletId,
      amount: newEventAmount,
      date: newEventDate,
      debtType: newDebtType,
      updatedAt: now,
    };

    // Validate old wallet (without creation event) if it changes.
    if (newSourceWalletId !== creationEvent.sourceWalletId) {
      await validateWalletAfterChange(
        creationEvent.sourceWalletId,
        [creationEvent.id],
        [],
      );
    }
    // Validate new wallet (with updated event).
    await validateWalletAfterChange(
      newSourceWalletId,
      [creationEvent.id],
      [simulated],
    );

    if (newCurrencyId !== debt.currencyId) {
      debtPatch.currencyId = newCurrencyId;
    }
    if (newDebtType !== debt.type) {
      debtPatch.type = newDebtType;
    }

    await db.table('debts').update(debtId, debtPatch);

    const eventPatch: Partial<FinancialEvent> = { updatedAt: now };
    if (newSourceWalletId !== creationEvent.sourceWalletId) {
      eventPatch.sourceWalletId = newSourceWalletId;
    }
    if (newEventAmount !== creationEvent.amount) {
      eventPatch.amount = newEventAmount;
    }
    if (newEventDate !== creationEvent.date) {
      eventPatch.date = newEventDate;
    }
    if (newDebtType !== creationEvent.debtType) {
      eventPatch.debtType = newDebtType;
    }
    if (Object.keys(eventPatch).length > 1) {
      await db.table('financialEvents').update(creationEvent.id, eventPatch);
    }
  });
}

/* ---------- Delete debt ---------- */

/**
 * Deletes a debt with no payments, along with its creation event.
 * Reference: 01 §7.5, 03 §3.6
 */
export async function deleteDebt(debtId: number): Promise<void> {
  return runInTransaction(async () => {
    const debt = await loadDebt(debtId);
    const payments = await loadPaymentsForDebt(debtId);
    if (payments.length > 0) {
      throw new ValidationError(
        'Cannot delete a debt with payments. Delete the payments first.',
      );
    }

    const creationEvent = debt.creationEventId
      ? await db.table('financialEvents').get(debt.creationEventId)
      : undefined;

    if (creationEvent) {
      await validateWalletAfterChange(
        creationEvent.sourceWalletId,
        [creationEvent.id],
        [],
      );
    }

    await db.table('debts').delete(debtId);
    if (creationEvent) {
      await db.table('financialEvents').delete(creationEvent.id);
    }
  });
}

/* ---------- Archive / unarchive ---------- */

export async function archiveDebt(debtId: number): Promise<void> {
  await loadDebt(debtId);
  await db.table('debts').update(debtId, {
    isArchived: true,
    updatedAt: Date.now(),
  });
}

export async function unarchiveDebt(debtId: number): Promise<void> {
  await loadDebt(debtId);
  await db.table('debts').update(debtId, {
    isArchived: false,
    updatedAt: Date.now(),
  });
}

/* ---------- Add payment ---------- */

/**
 * Adds a payment to a debt.
 * For PAYABLE debt → DEBT_PAYMENT event (money leaves wallet).
 * For RECEIVABLE debt → DEBT_RECEIPT event (money enters wallet).
 * Cross-currency payments use the full transfer logic (01 §7.3).
 */
export async function addPayment(input: AddPaymentInput): Promise<number> {
  assertNotFuture(input.date);

  return runInTransaction(async () => {
    const debt = await loadDebt(input.debtId);
    if (debt.isArchived) {
      throw new ArchivedEntityError(
        'Cannot add payment to an archived debt.',
      );
    }
    if (debt.status === 'settled') {
      throw new ValidationError('Debt is already settled.');
    }

    const wallet = await loadWallet(input.walletId);
    if (wallet.isArchived) {
      throw new ArchivedEntityError('Wallet is archived.');
    }

    const sameCurrency = wallet.currencyId === debt.currencyId;

    const resolved = resolveTransfer({
      sameCurrency,
      feeEnabled: input.feeEnabled,
      amountStored: input.amountStored,
      destinationAmountStored: input.destinationAmountStored,
      feeStored: input.feeStored,
      feeCurrency: input.feeCurrency,
      rateValue: input.rateValue,
      rateScale: input.rateScale,
    });

    if (resolved.destinationAmountStored <= 0) {
      throw new ValidationError('Payment amount must be positive.');
    }
    if (resolved.destinationAmountStored > debt.remainingAmount) {
      throw new ValidationError(
        'Payment exceeds the remaining debt amount.',
      );
    }

    const willHaveFee =
      resolved.feeEnabled && resolved.feeInSourceStored > 0;
    await validateFeeCategory(input.feeCategoryId, willHaveFee);

    const now = Date.now();

    const eventType =
      debt.type === 'PAYABLE' ? 'DEBT_PAYMENT' : 'DEBT_RECEIPT';

    const simulated: FinancialEvent = {
      id: Number.MAX_SAFE_INTEGER,
      type: eventType,
      sourceWalletId: input.walletId,
      amount: resolved.amountStored,
      destinationAmount: resolved.destinationAmountStored,
      exchangeRateValue: sameCurrency ? undefined : resolved.rateValue,
      exchangeRateScale: sameCurrency ? undefined : resolved.rateScale,
      date: input.date,
      categoryId: undefined,
      notes: input.notes,
      relatedEventId: undefined,
      debtId: input.debtId,
      eventGroupId: undefined,
      debtType: debt.type,
      adjustmentDirection: undefined,
      adjustmentNote: undefined,
      initialBalanceMarker: undefined,
      createdAt: now,
      updatedAt: now,
    };

    await validateWalletAfterChange(input.walletId, [], [simulated]);

    const eventId = (await db.table('financialEvents').add({
      type: eventType,
      sourceWalletId: input.walletId,
      amount: resolved.amountStored,
      destinationAmount: resolved.destinationAmountStored,
      exchangeRateValue: sameCurrency ? undefined : resolved.rateValue,
      exchangeRateScale: sameCurrency ? undefined : resolved.rateScale,
      debtId: input.debtId,
      debtType: debt.type,
      date: input.date,
      notes: input.notes,
      createdAt: now,
      updatedAt: now,
    })) as number;

    let feeId: number | undefined;
    if (willHaveFee) {
      feeId = (await db.table('financialEvents').add({
        type: 'TRANSFER_FEE',
        sourceWalletId: input.walletId,
        amount: resolved.feeInSourceStored,
        date: input.date,
        categoryId: input.feeCategoryId,
        eventGroupId: eventId,
        createdAt: now,
        updatedAt: now,
      })) as number;
    }

    await db.table('financialEvents').update(eventId, {
      eventGroupId: eventId,
    });

    const paymentId = (await db.table('debtPayments').add({
      debtId: input.debtId,
      financialEventId: eventId,
      notes: input.notes,
      createdAt: now,
      updatedAt: now,
    })) as number;

    void feeId;

    await recomputeDebtAfterPaymentChange(input.debtId, now);

    return paymentId;
  });
}

/* ---------- Update payment ---------- */

export async function updatePayment(
  paymentId: number,
  input: UpdatePaymentInput,
): Promise<void> {
  assertNotFuture(input.date);

  return runInTransaction(async () => {
    const paymentRow = await db.table('debtPayments').get(paymentId);
    if (!paymentRow) {
      throw new ValidationError(`Payment ${paymentId} not found.`);
    }
    const oldEvent = await db
      .table('financialEvents')
      .get(paymentRow.financialEventId);
    if (!oldEvent) {
      throw new ValidationError('Payment event not found.');
    }
    const debt = await loadDebt(paymentRow.debtId);
    if (debt.isArchived) {
      throw new ArchivedEntityError(
        'Cannot modify payment of an archived debt.',
      );
    }

    const wallet = await loadWallet(input.walletId);
    if (wallet.isArchived) {
      throw new ArchivedEntityError('Wallet is archived.');
    }

    const sameCurrency = wallet.currencyId === debt.currencyId;

    const resolved = resolveTransfer({
      sameCurrency,
      feeEnabled: input.feeEnabled,
      amountStored: input.amountStored,
      destinationAmountStored: input.destinationAmountStored,
      feeStored: input.feeStored,
      feeCurrency: input.feeCurrency,
      rateValue: input.rateValue,
      rateScale: input.rateScale,
    });

    if (resolved.destinationAmountStored <= 0) {
      throw new ValidationError('Payment amount must be positive.');
    }

    const paidOthers = await sumPaidDestinations(
      paymentRow.debtId,
      paymentId,
    );
    if (paidOthers + resolved.destinationAmountStored > debt.originalAmount) {
      throw new ValidationError(
        'Total payments would exceed the debt original amount.',
      );
    }

    const willHaveFee =
      resolved.feeEnabled && resolved.feeInSourceStored > 0;

    const oldFee = await loadFeeForPayment(oldEvent.id);

    let finalFeeCategoryId = input.feeCategoryId;
    if (willHaveFee && finalFeeCategoryId === undefined && oldFee) {
      finalFeeCategoryId = oldFee.categoryId;
    }
    await validateFeeCategory(finalFeeCategoryId, willHaveFee);

    const now = Date.now();
    const excludeIds: number[] = [oldEvent.id];
    if (oldFee) excludeIds.push(oldFee.id);

    const simulated: FinancialEvent = {
      ...oldEvent,
      sourceWalletId: input.walletId,
      amount: resolved.amountStored,
      destinationAmount: resolved.destinationAmountStored,
      exchangeRateValue: sameCurrency ? undefined : resolved.rateValue,
      exchangeRateScale: sameCurrency ? undefined : resolved.rateScale,
      date: input.date,
      notes: input.notes,
      updatedAt: now,
    };

    // Validate old wallet without the payment.
    if (oldEvent.sourceWalletId !== input.walletId) {
      await validateWalletAfterChange(
        oldEvent.sourceWalletId,
        excludeIds,
        [],
      );
    }
    // Validate new wallet with the new payment.
    await validateWalletAfterChange(input.walletId, excludeIds, [simulated]);

    await db.table('financialEvents').update(oldEvent.id, {
      sourceWalletId: input.walletId,
      amount: resolved.amountStored,
      destinationAmount: resolved.destinationAmountStored,
      exchangeRateValue: sameCurrency ? undefined : resolved.rateValue,
      exchangeRateScale: sameCurrency ? undefined : resolved.rateScale,
      date: input.date,
      notes: input.notes,
      updatedAt: now,
    });

    if (oldFee) {
      await db.table('financialEvents').delete(oldFee.id);
    }
    if (willHaveFee) {
      await db.table('financialEvents').add({
        type: 'TRANSFER_FEE',
        sourceWalletId: input.walletId,
        amount: resolved.feeInSourceStored,
        date: input.date,
        categoryId: finalFeeCategoryId,
        eventGroupId: oldEvent.id,
        createdAt: now,
        updatedAt: now,
      });
    }

    await db.table('debtPayments').update(paymentId, {
      notes: input.notes,
      updatedAt: now,
    });

    await recomputeDebtAfterPaymentChange(paymentRow.debtId, now);
  });
}

/* ---------- Delete payment ---------- */

/**
 * Deletes a payment (and its fee), then recomputes debt.
 * Reference: 03 §3.7
 */
export async function deletePayment(paymentId: number): Promise<void> {
  return runInTransaction(async () => {
    const paymentRow = await db.table('debtPayments').get(paymentId);
    if (!paymentRow) {
      throw new ValidationError(`Payment ${paymentId} not found.`);
    }
    const debt = await loadDebt(paymentRow.debtId);
    if (debt.isArchived) {
      throw new ArchivedEntityError(
        'Cannot delete payment of an archived debt.',
      );
    }

    const event = await db
      .table('financialEvents')
      .get(paymentRow.financialEventId);
    if (!event) {
      throw new ValidationError('Payment event not found.');
    }
    const fee = await loadFeeForPayment(event.id);

    const excludeIds = [event.id];
    if (fee) excludeIds.push(fee.id);

    await validateWalletAfterChange(event.sourceWalletId, excludeIds, []);

    await db.table('debtPayments').delete(paymentId);
    if (fee) await db.table('financialEvents').delete(fee.id);
    await db.table('financialEvents').delete(event.id);

    await recomputeDebtAfterPaymentChange(paymentRow.debtId, Date.now());
  });
}

/* ---------- Query ---------- */

export async function getDebt(id: number): Promise<Debt | undefined> {
  return db.table('debts').get(id);
}

export async function listDebts(): Promise<Debt[]> {
  return db.table('debts').toArray();
}

export async function listActiveDebts(): Promise<Debt[]> {
  return db.table('debts').filter((d) => !d.isArchived).toArray();
}

export async function listDebtsForPerson(
  personId: number,
): Promise<Debt[]> {
  return db.table('debts').where('personId').equals(personId).toArray();
}

export async function listPaymentsForDebt(
  debtId: number,
): Promise<DebtPayment[]> {
  return loadPaymentsForDebt(debtId);
}

export async function getPayment(
  id: number,
): Promise<DebtPayment | undefined> {
  return db.table('debtPayments').get(id);
}