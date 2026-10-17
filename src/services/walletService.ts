import { db } from '../db/database';
import type { Wallet } from '../db/types';
import {
  ArchivedEntityError,
  HistoricalNegativeBalanceError,
  ValidationError,
} from '../db/errors';
import { runInTransaction } from '../db/transaction';
import { toStoredAmount } from '../domain/mathService';
import { computeRunningBalance } from '../domain/balanceService';

/**
 * Creates a wallet, optionally with an initial balance event.
 * The initial balance is created atomically in the same transaction.
 * Reference: 01 §3.1, 03 §3.2, 03 §6.6
 */
export async function createWallet(input: {
  name: string;
  currencyId: number;
  allowNegative?: boolean;
  initialBalance?: number | string;
  notes?: string;
}): Promise<number> {
  if (!input.name.trim()) {
    throw new ValidationError('Wallet name is required.');
  }

  const currency = await db.table('currencies').get(input.currencyId);
  if (!currency) {
    throw new ValidationError(
      `Currency ${input.currencyId} not found.`,
    );
  }

  return runInTransaction(async () => {
    const now = Date.now();

    const maxSort = await db
      .table('wallets')
      .orderBy('sortOrder')
      .last();

    const nextSortOrder = maxSort ? maxSort.sortOrder + 1 : 0;

    const walletId = (await db.table('wallets').add({
      name: input.name.trim(),
      currencyId: input.currencyId,
      allowNegative: input.allowNegative ?? false,
      isArchived: false,
      sortOrder: nextSortOrder,
      notes: input.notes,
      createdAt: now,
      updatedAt: now,
    })) as number;

    if (input.initialBalance !== undefined) {
      const stored = toStoredAmount(input.initialBalance);
      if (stored > 0) {
        await db.table('financialEvents').add({
          type: 'INITIAL_BALANCE',
          sourceWalletId: walletId,
          amount: stored,
          initialBalanceMarker: walletId,
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    return walletId;
  });
}

/**
 * Updates a wallet.
 * Currency can only change when the wallet has no events.
 * Disabling allowNegative is rejected if the wallet ever had a
 * negative balance.
 * Reference: 01 §3.3, 03 §3.2
 */
export async function updateWallet(
  id: number,
  patch: Partial<
    Pick<
      Wallet,
      'name' | 'currencyId' | 'allowNegative' | 'notes'
    >
  >,
): Promise<void> {
  const wallet = await db.table('wallets').get(id);
  if (!wallet) {
    throw new ValidationError(`Wallet ${id} not found.`);
  }

  const now = Date.now();

  await runInTransaction(async () => {
    if (
      patch.currencyId !== undefined &&
      patch.currencyId !== wallet.currencyId
    ) {
      const currency = await db
        .table('currencies')
        .get(patch.currencyId);
      if (!currency) {
        throw new ValidationError(
          `Currency ${patch.currencyId} not found.`,
        );
      }

      const eventCount = await db
        .table('financialEvents')
        .filter(
          (e) =>
            e.sourceWalletId === id ||
            e.destinationWalletId === id,
        )
        .count();

      if (eventCount > 0) {
        throw new ValidationError(
          'Cannot change wallet currency: wallet has events.',
        );
      }
    }

    if (
      patch.allowNegative === false &&
      wallet.allowNegative === true
    ) {
      const events = await db
        .table('financialEvents')
        .filter(
          (e) =>
            e.sourceWalletId === id ||
            e.destinationWalletId === id,
        )
        .toArray();

      const running = computeRunningBalance(id, events);
      const hadNegative = running.some((r) => r.balance < 0);

      if (hadNegative) {
        throw new HistoricalNegativeBalanceError(
          'Cannot disable allowNegative: wallet had a negative balance before.',
        );
      }
    }

    await db.table('wallets').update(id, {
      ...patch,
      updatedAt: now,
    });
  });
}

/**
 * Archives a wallet.
 * If the archived wallet was the default (sortOrder = 0), it is moved
 * after all active wallets to preserve the default-wallet invariant.
 * Reference: 01 §3.3, 03 §3.2
 */
export async function archiveWallet(id: number): Promise<void> {
  const wallet = await db.table('wallets').get(id);
  if (!wallet) {
    throw new ValidationError(`Wallet ${id} not found.`);
  }

  await runInTransaction(async () => {
    const now = Date.now();

    await db.table('wallets').update(id, {
      isArchived: true,
      updatedAt: now,
    });

    if (wallet.sortOrder === 0) {
      const maxSort = await db
        .table('wallets')
        .orderBy('sortOrder')
        .last();
      const nextSort = maxSort ? maxSort.sortOrder + 1 : 1;
      await db.table('wallets').update(id, {
        sortOrder: nextSort,
        updatedAt: now,
      });
    }
  });
}

export async function unarchiveWallet(id: number): Promise<void> {
  await db.table('wallets').update(id, {
    isArchived: false,
    updatedAt: Date.now(),
  });
}

/**
 * Deletes a wallet. Rejected if the wallet has any events.
 * Reference: 01 §3.3, 03 §6.8
 */
export async function deleteWallet(id: number): Promise<void> {
  const wallet = await db.table('wallets').get(id);
  if (!wallet) {
    throw new ValidationError(`Wallet ${id} not found.`);
  }

  await runInTransaction(async () => {
    const eventCount = await db
      .table('financialEvents')
      .filter(
        (e) =>
          e.sourceWalletId === id ||
          e.destinationWalletId === id,
      )
      .count();

    if (eventCount > 0) {
      throw new ArchivedEntityError(
        'Cannot delete wallet: it has events. Archive it instead.',
      );
    }

    await db.table('wallets').delete(id);
  });
}

export async function listWallets(): Promise<Wallet[]> {
  return db.table('wallets').orderBy('sortOrder').toArray();
}

export async function listActiveWallets(): Promise<Wallet[]> {
  return db
    .table('wallets')
    .orderBy('sortOrder')
    .filter((w) => !w.isArchived)
    .toArray();
}

/**
 * Reorders wallets. The first active wallet becomes the default.
 * Reference: 01 §3, 03 §3.2
 */
/**
 * Reorders wallets.
 * - 'active': active wallets get 0, 1, 2…; archived are renumbered after.
 *   The first active wallet becomes the default.
 * - 'archived': archived wallets are numbered starting from
 *   (max active sortOrder + 1). Active wallets are untouched.
 * - 'all': all wallets get 0, 1, 2… (first active is the default).
 * Reference: 01 §3, 03 §3.2
 */
export async function reorderWallets(
  orderedIds: number[],
  mode: 'active' | 'archived' | 'all',
): Promise<void> {
  if (orderedIds.length === 0) return;

  const now = Date.now();

  await runInTransaction(async () => {
    const all = await db.table('wallets').toArray();

    if (mode === 'active') {
      let i = 0;
      for (const id of orderedIds) {
        await db.table('wallets').update(id, {
          sortOrder: i,
          updatedAt: now,
        });
        i += 1;
      }
      const activeCount = i;
      const archived = all
        .filter((w) => w.isArchived)
        .sort((a, b) => a.sortOrder - b.sortOrder);
      let j = activeCount;
      for (const w of archived) {
        await db.table('wallets').update(w.id, {
          sortOrder: j,
          updatedAt: now,
        });
        j += 1;
      }
      return;
    }

    if (mode === 'archived') {
      const activeMax = all
        .filter((w) => !w.isArchived)
        .reduce((max, w) => Math.max(max, w.sortOrder), -1);
      let i = activeMax + 1;
      for (const id of orderedIds) {
        await db.table('wallets').update(id, {
          sortOrder: i,
          updatedAt: now,
        });
        i += 1;
      }
      return;
    }

    for (let i = 0; i < orderedIds.length; i += 1) {
      await db.table('wallets').update(orderedIds[i], {
        sortOrder: i,
        updatedAt: now,
      });
    }
  });
}