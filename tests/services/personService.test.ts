import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../src/db/database';
import {
  ArchivedEntityError,
  ValidationError,
} from '../../src/db/errors';
import {
  archivePerson,
  createPerson,
  deletePerson,
  listActivePeople,
  listPeople,
  unarchivePerson,
  updatePerson,
} from '../../src/services/personService';
import { createCurrency } from '../../src/services/currencyService';
import { createWallet } from '../../src/services/walletService';

async function seedWallet(): Promise<number> {
  const currencyId = await createCurrency({
    name: 'USD',
    code: 'USD',
    decimalPlaces: 2,
  });
  return createWallet({ name: 'Main', currencyId });
}

describe('personService', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  describe('createPerson — 03 §3.4, 01 §11.3', () => {
    it('creates a person with valid input', async () => {
      const id = await createPerson({ name: 'Ali' });
      const stored = await db.table('people').get(id);
      expect(stored?.name).toBe('Ali');
      expect(stored?.isArchived).toBe(false);
    });

    it('rejects empty name', async () => {
      await expect(createPerson({ name: '   ' })).rejects.toThrow(
        ValidationError,
      );
    });
  });

  describe('updatePerson — 03 §3.4, 01 §11.3', () => {
    it('updates the name', async () => {
      const id = await createPerson({ name: 'Ali' });
      await updatePerson(id, { name: 'Ali Hassan' });
      expect((await db.table('people').get(id))?.name).toBe('Ali Hassan');
    });

    it('rejects empty new name', async () => {
      const id = await createPerson({ name: 'Ali' });
      await expect(
        updatePerson(id, { name: '' }),
      ).rejects.toThrow(ValidationError);
    });

    it('rejects unknown person', async () => {
      await expect(
        updatePerson(999, { name: 'X' }),
      ).rejects.toThrow(ValidationError);
    });
  });

  describe('archivePerson / unarchivePerson — 01 §11.3', () => {
    it('archives and restores', async () => {
      const id = await createPerson({ name: 'Ali' });
      await archivePerson(id);
      expect((await db.table('people').get(id))?.isArchived).toBe(true);
      await unarchivePerson(id);
      expect((await db.table('people').get(id))?.isArchived).toBe(false);
    });
  });

  describe('deletePerson — 03 §6.8', () => {
    it('deletes a person with no debts', async () => {
      const id = await createPerson({ name: 'Ali' });
      await deletePerson(id);
      expect(await db.table('people').get(id)).toBeUndefined();
    });

    it('rejects deletion when the person has debts', async () => {
      const walletId = await seedWallet();
      const personId = await createPerson({ name: 'Ali' });

      await db.table('debts').add({
        personId,
        type: 'PAYABLE',
        originalAmount: 100,
        currencyId: 1,
        remainingAmount: 100,
        status: 'active',
        isArchived: false,
        creationEventId: 1,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });

      await expect(deletePerson(personId)).rejects.toThrow(
        ArchivedEntityError,
      );
    });
  });

  describe('listPeople — 01 §11.3, 03 §3.4', () => {
    it('returns people sorted alphabetically', async () => {
      const idC = await createPerson({ name: 'C' });
      const idA = await createPerson({ name: 'A' });
      const idB = await createPerson({ name: 'B' });

      const list = await listPeople();
      expect(list.map((p) => p.id)).toEqual([idA, idB, idC]);
    });
  });

  describe('listActivePeople — 03 §3.4', () => {
    it('returns only active people', async () => {
      const idA = await createPerson({ name: 'A' });
      const idB = await createPerson({ name: 'B' });
      await archivePerson(idA);

      const active = await listActivePeople();
      expect(active.map((p) => p.id)).toEqual([idB]);
    });
  });
});