import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../src/db/database';
import {
  ArchivedEntityError,
  ValidationError,
} from '../../src/db/errors';
import {
  archiveCurrency,
  createCurrency,
  listCurrencies,
  reorderCurrencies,
  unarchiveCurrency,
  updateCurrency,
} from '../../src/services/currencyService';
import {
  archiveWallet,
  createWallet,
} from '../../src/services/walletService';

describe('currencyService', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  describe('createCurrency — 03 §3.1', () => {
    it('creates a currency with valid input', async () => {
      const id = await createCurrency({
        name: 'US Dollar',
        code: 'USD',
        symbol: '$',
        decimalPlaces: 2,
      });

      const stored = await db.table('currencies').get(id);
      expect(stored?.name).toBe('US Dollar');
      expect(stored?.code).toBe('USD');
      expect(stored?.isArchived).toBe(false);
      expect(stored?.isPrimary).toBe(false);
      expect(stored?.sortOrder).toBe(0);
    });

    it('assigns increasing sortOrder for new currencies', async () => {
      const id1 = await createCurrency({
        name: 'USD',
        code: 'USD',
        decimalPlaces: 2,
      });
      const id2 = await createCurrency({
        name: 'EUR',
        code: 'EUR',
        decimalPlaces: 2,
      });

      const c1 = await db.table('currencies').get(id1);
      const c2 = await db.table('currencies').get(id2);
      expect(c1?.sortOrder).toBe(0);
      expect(c2?.sortOrder).toBe(1);
    });

    it('rejects an empty name', async () => {
      await expect(
        createCurrency({ name: '   ', code: 'USD', decimalPlaces: 2 }),
      ).rejects.toThrow(ValidationError);
    });

    it('rejects an empty code', async () => {
      await expect(
        createCurrency({ name: 'USD', code: '', decimalPlaces: 2 }),
      ).rejects.toThrow(ValidationError);
    });

    it('rejects decimalPlaces below 0', async () => {
      await expect(
        createCurrency({ name: 'USD', code: 'USD', decimalPlaces: -1 }),
      ).rejects.toThrow(ValidationError);
    });

    it('rejects decimalPlaces above 3', async () => {
      await expect(
        createCurrency({ name: 'USD', code: 'USD', decimalPlaces: 4 }),
      ).rejects.toThrow(ValidationError);
    });
  });

  describe('updateCurrency — 03 §3.1, 02 §4.6.2', () => {
    it('updates name and decimalPlaces', async () => {
      const id = await createCurrency({
        name: 'Old',
        code: 'OLD',
        decimalPlaces: 2,
      });

      await updateCurrency(id, { name: 'New', decimalPlaces: 3 });

      const stored = await db.table('currencies').get(id);
      expect(stored?.name).toBe('New');
      expect(stored?.decimalPlaces).toBe(3);
    });

    it('rejects invalid decimalPlaces', async () => {
      const id = await createCurrency({
        name: 'USD',
        code: 'USD',
        decimalPlaces: 2,
      });

      await expect(
        updateCurrency(id, { decimalPlaces: 5 }),
      ).rejects.toThrow(ValidationError);
    });

    it('rejects a missing currency id', async () => {
      await expect(
        updateCurrency(999, { name: 'X' }),
      ).rejects.toThrow(ValidationError);
    });
  });

  describe('archiveCurrency — 01 §2, 03 §3.1', () => {
    it('archives a non-primary currency when more than one active', async () => {
      const id1 = await createCurrency({
        name: 'USD',
        code: 'USD',
        decimalPlaces: 2,
      });
      await createCurrency({
        name: 'EUR',
        code: 'EUR',
        decimalPlaces: 2,
      });

      await archiveCurrency(id1);

      const stored = await db.table('currencies').get(id1);
      expect(stored?.isArchived).toBe(true);
    });

    it('rejects archiving the last active currency', async () => {
      const id = await createCurrency({
        name: 'USD',
        code: 'USD',
        decimalPlaces: 2,
      });

      await expect(archiveCurrency(id)).rejects.toThrow(
        ArchivedEntityError,
      );
    });

    it('rejects archiving the primary currency', async () => {
      const id1 = await createCurrency({
        name: 'USD',
        code: 'USD',
        decimalPlaces: 2,
      });
      const id2 = await createCurrency({
        name: 'EUR',
        code: 'EUR',
        decimalPlaces: 2,
      });

      await reorderCurrencies([id1, id2], 'all');
      await expect(archiveCurrency(id1)).rejects.toThrow(
        ArchivedEntityError,
      );
    });

    it('rejects archiving a currency that still has an active wallet (2.27.0)', async () => {
      const id1 = await createCurrency({
        name: 'USD',
        code: 'USD',
        decimalPlaces: 2,
      });
      await createCurrency({
        name: 'EUR',
        code: 'EUR',
        decimalPlaces: 2,
      });
      await createWallet({ name: 'نقد', currencyId: id1, initialBalance: 100 });

      await expect(archiveCurrency(id1)).rejects.toThrow(
        'Cannot archive a currency with active wallets. Archive its wallets first.',
      );

      const stored = await db.table('currencies').get(id1);
      expect(stored?.isArchived).toBe(false);
    });

    it('archives a currency whose wallets are all archived', async () => {
      const id1 = await createCurrency({
        name: 'USD',
        code: 'USD',
        decimalPlaces: 2,
      });
      await createCurrency({
        name: 'EUR',
        code: 'EUR',
        decimalPlaces: 2,
      });
      const walletId = await createWallet({
        name: 'نقد قديم',
        currencyId: id1,
        initialBalance: 50,
      });
      await archiveWallet(walletId);

      await archiveCurrency(id1);

      const stored = await db.table('currencies').get(id1);
      expect(stored?.isArchived).toBe(true);
    });

    it('keeps the last-active rule ahead of the active-wallet rule', async () => {
      const id = await createCurrency({
        name: 'USD',
        code: 'USD',
        decimalPlaces: 2,
      });
      await createWallet({ name: 'نقد', currencyId: id });

      await expect(archiveCurrency(id)).rejects.toThrow(
        'Cannot archive the last active currency.',
      );
    });
  });

  describe('unarchiveCurrency — 03 §3.1', () => {
    it('restores an archived currency', async () => {
      const id1 = await createCurrency({
        name: 'USD',
        code: 'USD',
        decimalPlaces: 2,
      });
      await createCurrency({
        name: 'EUR',
        code: 'EUR',
        decimalPlaces: 2,
      });
      await archiveCurrency(id1);

      await unarchiveCurrency(id1);

      const stored = await db.table('currencies').get(id1);
      expect(stored?.isArchived).toBe(false);
    });
  });

  describe('listCurrencies — 03 §3.1', () => {
    it('returns currencies ordered by sortOrder', async () => {
      const id1 = await createCurrency({
        name: 'USD',
        code: 'USD',
        decimalPlaces: 2,
      });
      const id2 = await createCurrency({
        name: 'EUR',
        code: 'EUR',
        decimalPlaces: 2,
      });
      await reorderCurrencies([id2, id1], 'all');

      const list = await listCurrencies();
      expect(list.map((c) => c.id)).toEqual([id2, id1]);
    });
  });

  describe('reorderCurrencies — 01 §2, 03 §3.1', () => {
    it("mode 'all' sets sortOrder according to the given order", async () => {
      const id1 = await createCurrency({
        name: 'USD',
        code: 'USD',
        decimalPlaces: 2,
      });
      const id2 = await createCurrency({
        name: 'EUR',
        code: 'EUR',
        decimalPlaces: 2,
      });
      const id3 = await createCurrency({
        name: 'GBP',
        code: 'GBP',
        decimalPlaces: 2,
      });

      await reorderCurrencies([id3, id1, id2], 'all');

      const c1 = await db.table('currencies').get(id1);
      const c2 = await db.table('currencies').get(id2);
      const c3 = await db.table('currencies').get(id3);

      expect(c3?.sortOrder).toBe(0);
      expect(c1?.sortOrder).toBe(1);
      expect(c2?.sortOrder).toBe(2);
    });

    it("mode 'all' makes the first active currency the primary", async () => {
      const id1 = await createCurrency({
        name: 'USD',
        code: 'USD',
        decimalPlaces: 2,
      });
      const id2 = await createCurrency({
        name: 'EUR',
        code: 'EUR',
        decimalPlaces: 2,
      });

      await reorderCurrencies([id2, id1], 'all');

      const c1 = await db.table('currencies').get(id1);
      const c2 = await db.table('currencies').get(id2);
      expect(c2?.isPrimary).toBe(true);
      expect(c1?.isPrimary).toBe(false);
    });

    it("mode 'all' skips archived currencies when choosing the primary", async () => {
      const id1 = await createCurrency({
        name: 'USD',
        code: 'USD',
        decimalPlaces: 2,
      });
      const id2 = await createCurrency({
        name: 'EUR',
        code: 'EUR',
        decimalPlaces: 2,
      });
      await archiveCurrency(id1);

      await reorderCurrencies([id1, id2], 'all');

      const c1 = await db.table('currencies').get(id1);
      const c2 = await db.table('currencies').get(id2);
      expect(c1?.isPrimary).toBe(false);
      expect(c2?.isPrimary).toBe(true);
    });

    it("mode 'active' numbers active from 0, archived after, and makes the first active primary", async () => {
      const id1 = await createCurrency({
        name: 'USD',
        code: 'USD',
        decimalPlaces: 2,
      });
      const id2 = await createCurrency({
        name: 'EUR',
        code: 'EUR',
        decimalPlaces: 2,
      });
      const id3 = await createCurrency({
        name: 'GBP',
        code: 'GBP',
        decimalPlaces: 2,
      });
      const id4 = await createCurrency({
        name: 'JPY',
        code: 'JPY',
        decimalPlaces: 2,
      });
      // Archive id3 and id4.
      await archiveCurrency(id3);
      await archiveCurrency(id4);

      // Reorder actives: EUR, USD.
      await reorderCurrencies([id2, id1], 'active');

      const c1 = await db.table('currencies').get(id1);
      const c2 = await db.table('currencies').get(id2);
      const c3 = await db.table('currencies').get(id3);
      const c4 = await db.table('currencies').get(id4);

      // Actives renumbered.
      expect(c2?.sortOrder).toBe(0);
      expect(c1?.sortOrder).toBe(1);

      // Primary is the first active (EUR).
      expect(c2?.isPrimary).toBe(true);
      expect(c2?.primaryMarker).toBe(1);
      expect(c1?.isPrimary).toBe(false);
      expect(c1?.primaryMarker).toBeUndefined();

      // Archived numbered after.
      const archivedOrders = [c3?.sortOrder, c4?.sortOrder].sort();
      expect(archivedOrders).toEqual([2, 3]);

      // Archived are not primary.
      expect(c3?.isPrimary).toBe(false);
      expect(c4?.isPrimary).toBe(false);
    });

    it("mode 'archived' numbers archived from (max active + 1) and leaves primary untouched", async () => {
      const id1 = await createCurrency({
        name: 'USD',
        code: 'USD',
        decimalPlaces: 2,
      });
      const id2 = await createCurrency({
        name: 'EUR',
        code: 'EUR',
        decimalPlaces: 2,
      });
      const id3 = await createCurrency({
        name: 'GBP',
        code: 'GBP',
        decimalPlaces: 2,
      });
      const id4 = await createCurrency({
        name: 'JPY',
        code: 'JPY',
        decimalPlaces: 2,
      });

      // Make USD primary first.
      await reorderCurrencies([id1, id2], 'active');

      const usdBefore = await db.table('currencies').get(id1);
      expect(usdBefore?.isPrimary).toBe(true);
      expect(usdBefore?.primaryMarker).toBe(1);

      await archiveCurrency(id3);
      await archiveCurrency(id4);

      // Reorder archived: JPY then GBP.
      await reorderCurrencies([id4, id3], 'archived');

      const c1 = await db.table('currencies').get(id1);
      const c2 = await db.table('currencies').get(id2);
      const c3 = await db.table('currencies').get(id3);
      const c4 = await db.table('currencies').get(id4);

      // Primary untouched.
      expect(c1?.isPrimary).toBe(true);
      expect(c1?.primaryMarker).toBe(1);
      expect(c2?.isPrimary).toBe(false);

      // Actives' sortOrder untouched.
      expect(c1?.sortOrder).toBe(0);
      expect(c2?.sortOrder).toBe(1);

      // Archived numbered from 2.
      expect(c4?.sortOrder).toBe(2);
      expect(c3?.sortOrder).toBe(3);
    });

    it('does nothing when given an empty list', async () => {
      await reorderCurrencies([], 'all');
      const count = await db.table('currencies').count();
      expect(count).toBe(0);
    });
  });
});