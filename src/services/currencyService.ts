import { db } from '../db/database';
import type { Currency } from '../db/types';
import {
  ArchivedEntityError,
  ValidationError,
} from '../db/errors';
import { runInTransaction } from '../db/transaction';

/**
 * Creates a new currency.
 * Reference: 03 §3.1
 */
export async function createCurrency(input: {
  name: string;
  code: string;
  symbol?: string;
  fractionName?: string;
  decimalPlaces: number;
}): Promise<number> {
  if (!input.name.trim()) {
    throw new ValidationError('Currency name is required.');
  }
  if (!input.code.trim()) {
    throw new ValidationError('Currency code is required.');
  }
  if (
    !Number.isInteger(input.decimalPlaces) ||
    input.decimalPlaces < 0 ||
    input.decimalPlaces > 3
  ) {
    throw new ValidationError(
      'decimalPlaces must be an integer between 0 and 3.',
    );
  }

  const now = Date.now();

  const maxSort = await db
    .table('currencies')
    .orderBy('sortOrder')
    .last();

  const nextSortOrder = maxSort ? maxSort.sortOrder + 1 : 0;

  const id = await db.table('currencies').add({
    name: input.name.trim(),
    code: input.code.trim(),
    symbol: input.symbol,
    fractionName: input.fractionName,
    decimalPlaces: input.decimalPlaces,
    isArchived: false,
    isPrimary: false,
    sortOrder: nextSortOrder,
    createdAt: now,
    updatedAt: now,
  });

  return id as number;
}

/**
 * Updates a currency's descriptive fields.
 * Reference: 03 §3.1, 02 §4.6.2
 */
export async function updateCurrency(
  id: number,
  patch: Partial<
    Pick<Currency, 'name' | 'symbol' | 'fractionName' | 'decimalPlaces'>
  >,
): Promise<void> {
  if (
    patch.decimalPlaces !== undefined &&
    (!Number.isInteger(patch.decimalPlaces) ||
      patch.decimalPlaces < 0 ||
      patch.decimalPlaces > 3)
  ) {
    throw new ValidationError(
      'decimalPlaces must be an integer between 0 and 3.',
    );
  }

  const existing = await db.table('currencies').get(id);
  if (!existing) {
    throw new ValidationError(`Currency ${id} not found.`);
  }

  await db.table('currencies').update(id, {
    ...patch,
    updatedAt: Date.now(),
  });
}

/**
 * Archives a currency.
 * Rules: cannot archive the primary currency; cannot archive the last
 * active currency; cannot archive a currency that still has active
 * wallets (2.27.0 — otherwise those wallets show on the main screen but
 * vanish from the wallets overview and from every total).
 * Reference: 01 §2, 03 §3.1
 */
export async function archiveCurrency(id: number): Promise<void> {
  const existing = await db.table('currencies').get(id);
  if (!existing) {
    throw new ValidationError(`Currency ${id} not found.`);
  }
  if (existing.isPrimary) {
    throw new ArchivedEntityError(
      'Cannot archive the primary currency.',
    );
  }

  const activeCount = await db
    .table('currencies')
    .filter((c) => !c.isArchived)
    .count();

  if (activeCount <= 1) {
    throw new ArchivedEntityError(
      'Cannot archive the last active currency.',
    );
  }

  const activeWallets = await db
    .table('wallets')
    .filter((w) => !w.isArchived && w.currencyId === id)
    .count();

  if (activeWallets > 0) {
    throw new ArchivedEntityError(
      'Cannot archive a currency with active wallets. Archive its wallets first.',
    );
  }

  await db.table('currencies').update(id, {
    isArchived: true,
    updatedAt: Date.now(),
  });
}

export async function unarchiveCurrency(id: number): Promise<void> {
  await db.table('currencies').update(id, {
    isArchived: false,
    updatedAt: Date.now(),
  });
}

/**
 * Returns all currencies ordered by sortOrder.
 * Reference: 03 §3.1
 */
export async function listCurrencies(): Promise<Currency[]> {
  return db.table('currencies').orderBy('sortOrder').toArray();
}

/**
 * Reorders currencies by their given ids.
 * The first active currency becomes primary.
 * Reference: 01 §2, 03 §3.1
 */
/**
 * Reorders currencies by their given ids.
 * - 'active': active currencies get 0, 1, 2…; archived are renumbered
 *   after. The first active becomes primary. `primary_marker` is
 *   transferred atomically.
 * - 'archived': archived currencies are numbered starting from
 *   (max active sortOrder + 1). `is_primary` and `primary_marker` are
 *   untouched.
 * - 'all': all currencies get 0, 1, 2…; first active becomes primary.
 * Reference: 01 §2, 03 §3.1
 */
export async function reorderCurrencies(
  orderedIds: number[],
  mode: 'active' | 'archived' | 'all',
): Promise<void> {
  if (orderedIds.length === 0) return;

  const now = Date.now();

  await runInTransaction(async () => {
    if (mode === 'archived') {
      const all = await db.table('currencies').toArray();
      const activeMax = all
        .filter((c) => !c.isArchived)
        .reduce((max, c) => Math.max(max, c.sortOrder), -1);
      let i = activeMax + 1;
      for (const id of orderedIds) {
        await db.table('currencies').update(id, {
          sortOrder: i,
          updatedAt: now,
        });
        i += 1;
      }
      return;
    }

    // active | all — clear primary markers first (unique constraint).
    await db
      .table('currencies')
      .toCollection()
      .modify((row) => {
        row.isPrimary = false;
        row.primaryMarker = undefined;
      });

    if (mode === 'active') {
      let i = 0;
      for (const id of orderedIds) {
        await db.table('currencies').update(id, {
          sortOrder: i,
          updatedAt: now,
        });
        i += 1;
      }
      const activeCount = i;
      const all = await db.table('currencies').toArray();
      const archived = all
        .filter((c) => c.isArchived)
        .sort((a, b) => a.sortOrder - b.sortOrder);
      let j = activeCount;
      for (const c of archived) {
        await db.table('currencies').update(c.id, {
          sortOrder: j,
          updatedAt: now,
        });
        j += 1;
      }
    } else {
      for (let i = 0; i < orderedIds.length; i += 1) {
        await db.table('currencies').update(orderedIds[i], {
          sortOrder: i,
          updatedAt: now,
        });
      }
    }

    // Assign primary to the first active currency.
    const all = await db.table('currencies').toArray();
    const sortedActive = all
      .filter((c) => !c.isArchived)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    if (sortedActive.length > 0) {
      await db.table('currencies').update(sortedActive[0].id, {
        isPrimary: true,
        primaryMarker: 1,
        updatedAt: now,
      });
    }
  });
}