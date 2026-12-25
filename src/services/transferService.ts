import { db } from '../db/database';
import { listEventsTouchingWallet } from '../db/walletEventsQuery';
import type { FinancialEvent, Wallet } from '../db/types';
import {
  ArchivedEntityError,
  ValidationError,
} from '../db/errors';
import { runInTransaction } from '../db/transaction';
import { validateHistoricalBalance } from '../domain/balanceService';
import { resolveTransfer } from '../domain/transferMath';
import { reconcilePlanLinksForDeletedEvents } from './planService';
import { validateFeeCategory } from './feeValidation';

/* ---------- Input types ---------- */

export interface CreateTransferInput {
  sourceWalletId: number;
  destinationWalletId: number;
  /** YYYY-MM-DD */
  date: string;
  notes?: string;

  /** At least 2 of these 3 must be provided (when no fee). */
  amountStored?: number;
  destinationAmountStored?: number;
  rateValue?: number;
  rateScale?: number;

  /** Fee configuration. */
  feeEnabled: boolean;
  feeStored?: number;
  feeCurrency?: 'source' | 'destination';
  /** Required when the resolved fee > 0. */
  feeCategoryId?: number;
}

/* ---------- Helpers ---------- */

function todayLocalISO(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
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

async function loadEventsForWallet(
  walletId: number,
): Promise<FinancialEvent[]> {
  // R4 (2.23.0): استعلام مفهرس موحّد (انظر walletEventsQuery).
  return listEventsTouchingWallet(walletId);
}

async function loadFeeForTransfer(
  transferId: number,
): Promise<FinancialEvent | undefined> {
  const candidates = await db
    .table('financialEvents')
    .where('eventGroupId')
    .equals(transferId)
    .toArray();
  return candidates.find((e) => e.type === 'TRANSFER_FEE');
}

async function validateHypotheticalEvent(
  event: FinancialEvent,
  excludingEventIds: number[],
): Promise<void> {
  const exclude = new Set(excludingEventIds);

  const sourceWallet = await loadWallet(event.sourceWalletId);
  const sourceEvents = (
    await loadEventsForWallet(sourceWallet.id)
  ).filter((e) => !exclude.has(e.id));
  validateHistoricalBalance(sourceWallet, [...sourceEvents, event]);

  if (
    event.destinationWalletId !== undefined &&
    event.destinationWalletId !== event.sourceWalletId
  ) {
    const destWallet = await loadWallet(event.destinationWalletId);
    const destEvents = (
      await loadEventsForWallet(destWallet.id)
    ).filter((e) => !exclude.has(e.id));
    validateHistoricalBalance(destWallet, [...destEvents, event]);
  }
}

/* ---------- Create ---------- */

/**
 * Creates a transfer event and its fee event atomically.
 * eventGroupId is set to the transfer's own id (after insert).
 * Reference: 01 §6.7, 03 §6.12
 */
export async function createTransfer(
  input: CreateTransferInput,
): Promise<number> {
  if (input.sourceWalletId === input.destinationWalletId) {
    throw new ValidationError(
      'Source and destination wallets must differ.',
    );
  }
  assertNotFuture(input.date);

  return runInTransaction(async () => {
    const sourceWallet = await loadWallet(input.sourceWalletId);
    const destWallet = await loadWallet(input.destinationWalletId);

    if (sourceWallet.isArchived || destWallet.isArchived) {
      throw new ArchivedEntityError(
        'Cannot transfer using an archived wallet.',
      );
    }

    const sameCurrency =
      sourceWallet.currencyId === destWallet.currencyId;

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

    const willHaveFee =
      resolved.feeEnabled && resolved.feeInSourceStored > 0;
    await validateFeeCategory(input.feeCategoryId, willHaveFee);

    const now = Date.now();

    const simulated: FinancialEvent = {
      id: Number.MAX_SAFE_INTEGER,
      type: 'TRANSFER',
      sourceWalletId: input.sourceWalletId,
      destinationWalletId: input.destinationWalletId,
      amount: resolved.amountStored,
      destinationAmount: resolved.destinationAmountStored,
      exchangeRateValue: sameCurrency ? undefined : resolved.rateValue,
      exchangeRateScale: sameCurrency ? undefined : resolved.rateScale,
      date: input.date,
      categoryId: undefined,
      notes: input.notes,
      relatedEventId: undefined,
      debtId: undefined,
      eventGroupId: undefined,
      debtType: undefined,
      adjustmentDirection: undefined,
      adjustmentNote: undefined,
      initialBalanceMarker: undefined,
      source: 'manual',
      createdAt: now,
      updatedAt: now,
    };

    await validateHypotheticalEvent(simulated, []);

    const { id: _ignoredId, ...transferToInsert } = simulated;
    void _ignoredId;

    const transferId = (await db
      .table('financialEvents')
      .add(transferToInsert)) as number;

    if (willHaveFee) {
      await db.table('financialEvents').add({
        type: 'TRANSFER_FEE',
        sourceWalletId: input.sourceWalletId,
        amount: resolved.feeInSourceStored,
        date: input.date,
        categoryId: input.feeCategoryId,
        eventGroupId: transferId,
        source: 'manual',
        createdAt: now,
        updatedAt: now,
      });
    }

    await db.table('financialEvents').update(transferId, {
      eventGroupId: transferId,
    });

    return transferId;
  });
}

/* ---------- Update ---------- */

/**
 * Updates a transfer and its fee atomically.
 * Reference: 01 §6.5
 */
export async function updateTransfer(
  transferId: number,
  input: CreateTransferInput,
): Promise<void> {
  if (input.sourceWalletId === input.destinationWalletId) {
    throw new ValidationError(
      'Source and destination wallets must differ.',
    );
  }
  assertNotFuture(input.date);

  return runInTransaction(async () => {
    const existing = await db
      .table('financialEvents')
      .get(transferId);
    if (!existing || existing.type !== 'TRANSFER') {
      throw new ValidationError(`Transfer ${transferId} not found.`);
    }

    // أ2: تحويل مرتبط بدفعة خطة مؤرشفة لا يُعدَّل —
    // تعديله بينما الخطة مقفلة يفسد ح rspa منفَّذها (المواصفة 03 §3.9).
    const linkedPayments = await db
      .table('planPayments')
      .where('financialEventId')
      .equals(transferId)
      .toArray();
    if (linkedPayments.length > 0) {
      for (const p of linkedPayments) {
        const plan = await db.table('financialPlans').get(p.planId);
        if (plan?.isArchived) {
          throw new ArchivedEntityError(
            'الخطة مؤرشفة؛ ألغِ الأرشفة أولاً.',
          );
        }
      }
    }

    const sourceWallet = await loadWallet(input.sourceWalletId);
    const destWallet = await loadWallet(input.destinationWalletId);

    if (sourceWallet.isArchived || destWallet.isArchived) {
      throw new ArchivedEntityError(
        'Cannot transfer using an archived wallet.',
      );
    }

    const sameCurrency =
      sourceWallet.currencyId === destWallet.currencyId;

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

    const willHaveFee =
      resolved.feeEnabled && resolved.feeInSourceStored > 0;

    const oldFee = await loadFeeForTransfer(transferId);

    // ج3: احتفاظ تصنيف الرسوم عند تعديل التحويل — يُبقى تصنيف الرسوم
    // القديم كلما استمر وجود رسوم ولم يُمرَّر تصنيف جديد، مهما تغيّر
    // مقدار الرسوم (سابقاً كان يُسقط التعويض عند اختلاف المبلغ
    // فيُلزِم المستخدم بإعادة الاختيار بلا سبب).
    let finalFeeCategoryId = input.feeCategoryId;
    if (willHaveFee && finalFeeCategoryId === undefined) {
      finalFeeCategoryId = oldFee?.categoryId;
    }
    await validateFeeCategory(finalFeeCategoryId, willHaveFee);

    const now = Date.now();
    const excludeIds: number[] = [transferId];
    if (oldFee) excludeIds.push(oldFee.id);

    const simulated: FinancialEvent = {
      ...existing,
      sourceWalletId: input.sourceWalletId,
      destinationWalletId: input.destinationWalletId,
      amount: resolved.amountStored,
      destinationAmount: resolved.destinationAmountStored,
      exchangeRateValue: sameCurrency ? undefined : resolved.rateValue,
      exchangeRateScale: sameCurrency ? undefined : resolved.rateScale,
      date: input.date,
      notes: input.notes,
      updatedAt: now,
    };

    await validateHypotheticalEvent(simulated, excludeIds);
    // المحافظ التي غادرها التحويل تفقد أثره: افحصها أيضاً.
    for (const walletId of [existing.sourceWalletId, existing.destinationWalletId]) {
      if (
        walletId === undefined ||
        walletId === input.sourceWalletId ||
        walletId === input.destinationWalletId
      ) continue;
      const events = (await loadEventsForWallet(walletId)).filter(
        (e) => !excludeIds.includes(e.id),
      );
      validateHistoricalBalance(await loadWallet(walletId), events);
    }

    await db.table('financialEvents').update(transferId, {
      sourceWalletId: input.sourceWalletId,
      destinationWalletId: input.destinationWalletId,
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
        sourceWalletId: input.sourceWalletId,
        amount: resolved.feeInSourceStored,
        date: input.date,
        categoryId: finalFeeCategoryId,
        eventGroupId: transferId,
        source: 'manual',
        createdAt: now,
        updatedAt: now,
      });
    }
  });
}

/* ---------- Delete ---------- */

/**
 * Deletes a transfer and its fee atomically.
 * Validates destination balance after removal (removing an addition
 * can create a negative historical balance).
 * Reference: 01 §12.2
 */
export async function deleteTransfer(transferId: number): Promise<void> {
  return runInTransaction(async () => {
    const transfer = await db
      .table('financialEvents')
      .get(transferId);
    if (!transfer || transfer.type !== 'TRANSFER') {
      throw new ValidationError(`Transfer ${transferId} not found.`);
    }

    const fee = await loadFeeForTransfer(transferId);

    // فصل الدفعة المرتبطة بالخطة قبل شطب الحركة (أ2): رفض خطة مؤرشفة،
    // تفريغ الربط، وإعادة فتح الخطة التي اكتملت اكتمالاً زائفاً.
    // الدالة لا تفعل شيئاً إن لم توجد دفعات مرتبطة.
    await reconcilePlanLinksForDeletedEvents([transferId]);

    const excludeIds = new Set<number>([transferId]);
    if (fee) excludeIds.add(fee.id);

    if (transfer.destinationWalletId !== undefined) {
      const destWallet = await loadWallet(transfer.destinationWalletId);
      const destEvents = (
        await loadEventsForWallet(destWallet.id)
      ).filter((e) => !excludeIds.has(e.id));
      validateHistoricalBalance(destWallet, destEvents);
    }

    if (fee) {
      await db.table('financialEvents').delete(fee.id);
    }
    await db.table('financialEvents').delete(transferId);
  });
}

/* ---------- Query ---------- */

export async function listTransfers(): Promise<FinancialEvent[]> {
  return db
    .table('financialEvents')
    .where('type')
    .equals('TRANSFER')
    .toArray();
}

export async function getTransfer(
  id: number,
): Promise<FinancialEvent | undefined> {
  const t = await db.table('financialEvents').get(id);
  return t?.type === 'TRANSFER' ? t : undefined;
}

export async function getTransferFee(
  transferId: number,
): Promise<FinancialEvent | undefined> {
  return loadFeeForTransfer(transferId);
}