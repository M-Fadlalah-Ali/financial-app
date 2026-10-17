import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../src/db/database';
import {
  ArchivedEntityError,
  HistoricalNegativeBalanceError,
  ValidationError,
} from '../../src/db/errors';
import { createCurrency } from '../../src/services/currencyService';
import {
  archiveWallet,
  createWallet,
  deleteWallet,
  listActiveWallets,
  listWallets,
  reorderWallets,
  unarchiveWallet,
  updateWallet,
} from '../../src/services/walletService';

async function seedCurrency(): Promise<number> {
  return createCurrency({
    name: 'US Dollar',
    code: 'USD',
    symbol: '$',
    decimalPlaces: 2,
  });
}

describe('walletService', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  describe('createWallet — 01 §3.1, 03 §3.2', () => {
    it('creates a wallet without initial balance', async () => {
      const currencyId = await seedCurrency();
      const id = await createWallet({ name: 'Main', currencyId });

      const stored = await db.table('wallets').get(id);
      expect(stored?.name).toBe('Main');
      expect(stored?.currencyId).toBe(currencyId);
      expect(stored?.allowNegative).toBe(false);
      expect(stored?.isArchived).toBe(false);
      expect(stored?.sortOrder).toBe(0);

      const eventCount = await db.table('financialEvents').count();
      expect(eventCount).toBe(0);
    });

    it('creates a wallet with initial balance as a separate event', async () => {
      const currencyId = await seedCurrency();
      const id = await createWallet({
        name: 'Main',
        currencyId,
        initialBalance: 100.5,
      });

      const events = await db.table('financialEvents').toArray();
      expect(events).toHaveLength(1);
      expect(events[0].type).toBe('INITIAL_BALANCE');
      expect(events[0].amount).toBe(1005000);
      expect(events[0].sourceWalletId).toBe(id);
      expect(events[0].initialBalanceMarker).toBe(id);
      expect(events[0].date).toBeUndefined();
    });

    it('rejects empty name', async () => {
      const currencyId = await seedCurrency();
      await expect(
        createWallet({ name: '   ', currencyId }),
      ).rejects.toThrow(ValidationError);
    });

    it('rejects missing currency', async () => {
      await expect(
        createWallet({ name: 'Main', currencyId: 999 }),
      ).rejects.toThrow(ValidationError);
    });

    it('creates initial balance of zero as no event', async () => {
      const currencyId = await seedCurrency();
      const id = await createWallet({
        name: 'Main',
        currencyId,
        initialBalance: 0,
      });

      const events = await db
        .table('financialEvents')
        .filter((e) => e.sourceWalletId === id)
        .count();
      expect(events).toBe(0);
    });

    it('assigns increasing sortOrder', async () => {
      const currencyId = await seedCurrency();
      const id1 = await createWallet({ name: 'A', currencyId });
      const id2 = await createWallet({ name: 'B', currencyId });

      const w1 = await db.table('wallets').get(id1);
      const w2 = await db.table('wallets').get(id2);
      expect(w1?.sortOrder).toBe(0);
      expect(w2?.sortOrder).toBe(1);
    });
  });

  describe('updateWallet — 01 §3.3, 03 §3.2', () => {
    it('updates name and notes', async () => {
      const currencyId = await seedCurrency();
      const id = await createWallet({ name: 'Old', currencyId });

      await updateWallet(id, { name: 'New', notes: 'hello' });

      const stored = await db.table('wallets').get(id);
      expect(stored?.name).toBe('New');
      expect(stored?.notes).toBe('hello');
    });

    it('rejects currency change when wallet has events', async () => {
      const currencyId = await seedCurrency();
      const otherCurrencyId = await createCurrency({
        name: 'Euro',
        code: 'EUR',
        decimalPlaces: 2,
      });
      const id = await createWallet({
        name: 'Main',
        currencyId,
        initialBalance: 10,
      });

      await expect(
        updateWallet(id, { currencyId: otherCurrencyId }),
      ).rejects.toThrow(ValidationError);
    });

    it('allows currency change when wallet has no events', async () => {
      const currencyId = await seedCurrency();
      const otherCurrencyId = await createCurrency({
        name: 'Euro',
        code: 'EUR',
        decimalPlaces: 2,
      });
      const id = await createWallet({ name: 'Main', currencyId });

      await updateWallet(id, { currencyId: otherCurrencyId });

      const stored = await db.table('wallets').get(id);
      expect(stored?.currencyId).toBe(otherCurrencyId);
    });

    it('rejects disabling allowNegative when a historical balance was negative', async () => {
      const currencyId = await seedCurrency();
      const id = await createWallet({
        name: 'Main',
        currencyId,
        allowNegative: true,
      });

      const now = Date.now();
      await db.table('financialEvents').add({
        type: 'EXPENSE',
        sourceWalletId: id,
        amount: 100,
        date: '2026-10-01',
        createdAt: now,
        updatedAt: now,
      });

      await expect(
        updateWallet(id, { allowNegative: false }),
      ).rejects.toThrow(HistoricalNegativeBalanceError);
    });

    it('allows disabling allowNegative when no historical negative balance', async () => {
      const currencyId = await seedCurrency();
      const id = await createWallet({
        name: 'Main',
        currencyId,
        allowNegative: true,
        initialBalance: 100,
      });

      await updateWallet(id, { allowNegative: false });

      const stored = await db.table('wallets').get(id);
      expect(stored?.allowNegative).toBe(false);
    });

    it('rejects unknown wallet', async () => {
      await expect(
        updateWallet(999, { name: 'X' }),
      ).rejects.toThrow(ValidationError);
    });
  });

  describe('archiveWallet — 01 §3.3, 03 §3.2', () => {
    it('archives a wallet', async () => {
      const currencyId = await seedCurrency();
      const id = await createWallet({ name: 'Main', currencyId });

      await archiveWallet(id);

      const stored = await db.table('wallets').get(id);
      expect(stored?.isArchived).toBe(true);
    });

    it('moves default wallet to end when archived', async () => {
      const currencyId = await seedCurrency();
      const id1 = await createWallet({ name: 'A', currencyId });
      const id2 = await createWallet({ name: 'B', currencyId });

      expect((await db.table('wallets').get(id1))?.sortOrder).toBe(0);
      await archiveWallet(id1);

      const w1 = await db.table('wallets').get(id1);
      const w2 = await db.table('wallets').get(id2);
      expect(w1?.isArchived).toBe(true);
      expect(w1?.sortOrder).toBeGreaterThan(w2?.sortOrder ?? 0);
    });
  });

  describe('unarchiveWallet — 03 §3.2', () => {
    it('restores an archived wallet', async () => {
      const currencyId = await seedCurrency();
      const id = await createWallet({ name: 'Main', currencyId });
      await archiveWallet(id);
      await unarchiveWallet(id);

      const stored = await db.table('wallets').get(id);
      expect(stored?.isArchived).toBe(false);
    });
  });

  describe('deleteWallet — 01 §3.3, 03 §6.8', () => {
    it('deletes a wallet with no events', async () => {
      const currencyId = await seedCurrency();
      const id = await createWallet({ name: 'Main', currencyId });

      await deleteWallet(id);

      expect(await db.table('wallets').get(id)).toBeUndefined();
    });

    it('rejects deletion when wallet has events', async () => {
      const currencyId = await seedCurrency();
      const id = await createWallet({
        name: 'Main',
        currencyId,
        initialBalance: 10,
      });

      await expect(deleteWallet(id)).rejects.toThrow(
        ArchivedEntityError,
      );
    });
  });

  describe('listWallets, listActiveWallets — 03 §3.2', () => {
    it('lists wallets ordered by sortOrder', async () => {
      const currencyId = await seedCurrency();
      const id1 = await createWallet({ name: 'A', currencyId });
      const id2 = await createWallet({ name: 'B', currencyId });
      await reorderWallets([id2, id1], 'all');

      const list = await listWallets();
      expect(list.map((w) => w.id)).toEqual([id2, id1]);
    });

    it('lists only active wallets', async () => {
      const currencyId = await seedCurrency();
      const id1 = await createWallet({ name: 'A', currencyId });
      const id2 = await createWallet({ name: 'B', currencyId });
      await archiveWallet(id1);

      const active = await listActiveWallets();
      expect(active.map((w) => w.id)).toEqual([id2]);
    });
  });

  describe('reorderWallets — 01 §3, 03 §3.2', () => {
    it("mode 'all' applies the given order as sortOrder", async () => {
      const currencyId = await seedCurrency();
      const id1 = await createWallet({ name: 'A', currencyId });
      const id2 = await createWallet({ name: 'B', currencyId });
      const id3 = await createWallet({ name: 'C', currencyId });

      await reorderWallets([id3, id1, id2], 'all');

      expect((await db.table('wallets').get(id3))?.sortOrder).toBe(0);
      expect((await db.table('wallets').get(id1))?.sortOrder).toBe(1);
      expect((await db.table('wallets').get(id2))?.sortOrder).toBe(2);
    });

    it("mode 'active' numbers active from 0 and archived after them", async () => {
      const currencyId = await seedCurrency();
      const id1 = await createWallet({ name: 'A', currencyId });
      const id2 = await createWallet({ name: 'B', currencyId });
      const id3 = await createWallet({ name: 'C', currencyId });
      const id4 = await createWallet({ name: 'D', currencyId });
      // Archive id3 and id4.
      await archiveWallet(id3);
      await archiveWallet(id4);

      // Reorder actives: B, A.
      await reorderWallets([id2, id1], 'active');

      const w1 = await db.table('wallets').get(id1);
      const w2 = await db.table('wallets').get(id2);
      const w3 = await db.table('wallets').get(id3);
      const w4 = await db.table('wallets').get(id4);

      expect(w2?.sortOrder).toBe(0);
      expect(w1?.sortOrder).toBe(1);
      // Archived now numbered after the two active slots.
      const archivedOrders = [w3?.sortOrder, w4?.sortOrder].sort();
      expect(archivedOrders).toEqual([2, 3]);
    });

    it("mode 'archived' numbers archived from (max active + 1) and leaves actives untouched", async () => {
      const currencyId = await seedCurrency();
      const id1 = await createWallet({ name: 'A', currencyId });
      const id2 = await createWallet({ name: 'B', currencyId });
      const id3 = await createWallet({ name: 'C', currencyId });
      const id4 = await createWallet({ name: 'D', currencyId });
      await archiveWallet(id3);
      await archiveWallet(id4);

      // Record active orders before.
      const a1Before = (await db.table('wallets').get(id1))?.sortOrder;
      const a2Before = (await db.table('wallets').get(id2))?.sortOrder;

      await reorderWallets([id4, id3], 'archived');

      const a1 = await db.table('wallets').get(id1);
      const a2 = await db.table('wallets').get(id2);
      const w3 = await db.table('wallets').get(id3);
      const w4 = await db.table('wallets').get(id4);

      // Actives untouched.
      expect(a1?.sortOrder).toBe(a1Before);
      expect(a2?.sortOrder).toBe(a2Before);

      // Archived numbered from 2 (after two active slots at 0, 1).
      expect(w4?.sortOrder).toBe(2);
      expect(w3?.sortOrder).toBe(3);
    });

    it('does nothing on empty list', async () => {
      await reorderWallets([], 'all');
      const count = await db.table('wallets').count();
      expect(count).toBe(0);
    });
  });
});