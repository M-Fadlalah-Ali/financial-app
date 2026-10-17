import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../src/db/database';
import {
  ArchivedEntityError,
  ValidationError,
} from '../../src/db/errors';
import {
  archiveCategory,
  createCategory,
  deleteCategory,
  listActiveCategoriesByType,
  listCategories,
  reorderCategoriesByType,
  unarchiveCategory,
  updateCategory,
} from '../../src/services/categoryService';
import { createWallet } from '../../src/services/walletService';
import { createCurrency } from '../../src/services/currencyService';

async function seedWallet(): Promise<number> {
  const currencyId = await createCurrency({
    name: 'USD',
    code: 'USD',
    decimalPlaces: 2,
  });
  return createWallet({ name: 'Main', currencyId });
}

describe('categoryService', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  describe('createCategory — 03 §3.3, 01 §11.1', () => {
    it('creates a category with valid input', async () => {
      const id = await createCategory({
        name: 'Food',
        type: 'EXPENSE',
        icon: 'restaurant',
        color: '#fff',
      });

      const stored = await db.table('categories').get(id);
      expect(stored?.name).toBe('Food');
      expect(stored?.type).toBe('EXPENSE');
      expect(stored?.icon).toBe('restaurant');
      expect(stored?.isArchived).toBe(false);
      expect(stored?.sortOrder).toBe(0);
    });

    it('assigns per-type increasing sortOrder', async () => {
      const id1 = await createCategory({ name: 'A', type: 'EXPENSE' });
      const id2 = await createCategory({ name: 'B', type: 'EXPENSE' });
      const id3 = await createCategory({ name: 'C', type: 'INCOME' });

      expect((await db.table('categories').get(id1))?.sortOrder).toBe(0);
      expect((await db.table('categories').get(id2))?.sortOrder).toBe(1);
      expect((await db.table('categories').get(id3))?.sortOrder).toBe(0);
    });

    it('rejects empty name', async () => {
      await expect(
        createCategory({ name: '   ', type: 'EXPENSE' }),
      ).rejects.toThrow(ValidationError);
    });

    it('rejects invalid type', async () => {
      await expect(
        createCategory({
          name: 'X',
          // @ts-expect-error — deliberate invalid value
          type: 'SOMETHING',
        }),
      ).rejects.toThrow(ValidationError);
    });
  });

  describe('updateCategory — 01 §11.1', () => {
    it('allows widening EXPENSE to BOTH', async () => {
      const id = await createCategory({ name: 'A', type: 'EXPENSE' });
      await updateCategory(id, { type: 'BOTH' });
      expect((await db.table('categories').get(id))?.type).toBe('BOTH');
    });

    it('allows widening INCOME to BOTH', async () => {
      const id = await createCategory({ name: 'A', type: 'INCOME' });
      await updateCategory(id, { type: 'BOTH' });
      expect((await db.table('categories').get(id))?.type).toBe('BOTH');
    });

    it('rejects flipping EXPENSE to INCOME', async () => {
      const id = await createCategory({ name: 'A', type: 'EXPENSE' });
      await expect(
        updateCategory(id, { type: 'INCOME' }),
      ).rejects.toThrow(ValidationError);
    });

    it('rejects narrowing BOTH to EXPENSE', async () => {
      const id = await createCategory({ name: 'A', type: 'BOTH' });
      await expect(
        updateCategory(id, { type: 'EXPENSE' }),
      ).rejects.toThrow(ValidationError);
    });

    it('allows updating name, icon, color', async () => {
      const id = await createCategory({ name: 'A', type: 'EXPENSE' });
      await updateCategory(id, {
        name: 'B',
        icon: 'home',
        color: '#000',
      });
      const stored = await db.table('categories').get(id);
      expect(stored?.name).toBe('B');
      expect(stored?.icon).toBe('home');
      expect(stored?.color).toBe('#000');
    });

    it('rejects unknown category', async () => {
      await expect(
        updateCategory(999, { name: 'X' }),
      ).rejects.toThrow(ValidationError);
    });
  });

  describe('archiveCategory — 01 §11.1', () => {
    it('archives a category', async () => {
      const id = await createCategory({ name: 'A', type: 'EXPENSE' });
      await archiveCategory(id);
      expect((await db.table('categories').get(id))?.isArchived).toBe(
        true,
      );
    });
  });

  describe('unarchiveCategory — 01 §11.1', () => {
    it('restores an archived category', async () => {
      const id = await createCategory({ name: 'A', type: 'EXPENSE' });
      await archiveCategory(id);
      await unarchiveCategory(id);
      expect((await db.table('categories').get(id))?.isArchived).toBe(
        false,
      );
    });
  });

  describe('deleteCategory — 03 §6.8', () => {
    it('deletes an unused category', async () => {
      const id = await createCategory({ name: 'A', type: 'EXPENSE' });
      await deleteCategory(id);
      expect(await db.table('categories').get(id)).toBeUndefined();
    });

    it('rejects deletion when the category is used by an event', async () => {
      const walletId = await seedWallet();
      const categoryId = await createCategory({
        name: 'A',
        type: 'EXPENSE',
      });

      await db.table('financialEvents').add({
        type: 'EXPENSE',
        sourceWalletId: walletId,
        amount: 100,
        date: '2026-10-07',
        categoryId,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });

      await expect(deleteCategory(categoryId)).rejects.toThrow(
        ArchivedEntityError,
      );
    });
  });

  describe('listActiveCategoriesByType — 03 §3.3', () => {
    it('returns only active categories of the given type, sorted', async () => {
      const id1 = await createCategory({ name: 'A', type: 'EXPENSE' });
      const id2 = await createCategory({ name: 'B', type: 'EXPENSE' });
      await createCategory({ name: 'C', type: 'INCOME' });
      await archiveCategory(id1);

      const list = await listActiveCategoriesByType('EXPENSE');
      expect(list.map((c) => c.id)).toEqual([id2]);
    });
  });

  describe('listCategories — 03 §3.3', () => {
    it('returns all categories including archived', async () => {
      const id1 = await createCategory({ name: 'A', type: 'EXPENSE' });
      const id2 = await createCategory({ name: 'B', type: 'INCOME' });
      await archiveCategory(id1);

      const list = await listCategories();
      expect(list).toHaveLength(2);
      expect(list.map((c) => c.id).sort()).toEqual([id1, id2].sort());
    });
  });

  describe('reorderCategoriesByType — 01 §11.1, 03 §3.3', () => {
    it("mode 'all' applies sortOrder within the given type only", async () => {
      const id1 = await createCategory({ name: 'A', type: 'EXPENSE' });
      const id2 = await createCategory({ name: 'B', type: 'EXPENSE' });
      const incomeId = await createCategory({
        name: 'C',
        type: 'INCOME',
      });

      await reorderCategoriesByType('EXPENSE', [id2, id1], 'all');

      expect((await db.table('categories').get(id2))?.sortOrder).toBe(0);
      expect((await db.table('categories').get(id1))?.sortOrder).toBe(1);
      expect((await db.table('categories').get(incomeId))?.sortOrder).toBe(
        0,
      );
    });

    it("mode 'all' skips non-matching ids but keeps their array position", async () => {
      const expId = await createCategory({ name: 'A', type: 'EXPENSE' });
      const incId = await createCategory({ name: 'B', type: 'INCOME' });

      await reorderCategoriesByType('EXPENSE', [incId, expId], 'all');

      // incId is skipped (different type). expId receives sortOrder = 1
      // because it occupied index 1 in the given array.
      // The UI never sends mixed types; this is a defensive case only.
      expect((await db.table('categories').get(incId))?.sortOrder).toBe(
        0,
      );
      expect((await db.table('categories').get(expId))?.sortOrder).toBe(
        1,
      );
    });

    it("mode 'active' numbers active of the given type from 0, archived after", async () => {
      const id1 = await createCategory({ name: 'A', type: 'EXPENSE' });
      const id2 = await createCategory({ name: 'B', type: 'EXPENSE' });
      const id3 = await createCategory({ name: 'C', type: 'EXPENSE' });
      const id4 = await createCategory({ name: 'D', type: 'EXPENSE' });
      // Also a category of another type to verify isolation.
      const incomeId = await createCategory({
        name: 'IncomeX',
        type: 'INCOME',
      });

      await archiveCategory(id3);
      await archiveCategory(id4);

      // Reorder actives: B, A.
      await reorderCategoriesByType('EXPENSE', [id2, id1], 'active');

      const c1 = await db.table('categories').get(id1);
      const c2 = await db.table('categories').get(id2);
      const c3 = await db.table('categories').get(id3);
      const c4 = await db.table('categories').get(id4);
      const income = await db.table('categories').get(incomeId);

      expect(c2?.sortOrder).toBe(0);
      expect(c1?.sortOrder).toBe(1);

      // Archived of the same type are numbered after.
      const archivedOrders = [c3?.sortOrder, c4?.sortOrder].sort();
      expect(archivedOrders).toEqual([2, 3]);

      // Other type untouched.
      expect(income?.sortOrder).toBe(0);
    });

    it("mode 'archived' numbers archived of the given type from (max active + 1) and leaves actives untouched", async () => {
      const id1 = await createCategory({ name: 'A', type: 'EXPENSE' });
      const id2 = await createCategory({ name: 'B', type: 'EXPENSE' });
      const id3 = await createCategory({ name: 'C', type: 'EXPENSE' });
      const id4 = await createCategory({ name: 'D', type: 'EXPENSE' });

      await archiveCategory(id3);
      await archiveCategory(id4);

      const a1Before = (await db.table('categories').get(id1))?.sortOrder;
      const a2Before = (await db.table('categories').get(id2))?.sortOrder;

      await reorderCategoriesByType('EXPENSE', [id4, id3], 'archived');

      const c1 = await db.table('categories').get(id1);
      const c2 = await db.table('categories').get(id2);
      const c3 = await db.table('categories').get(id3);
      const c4 = await db.table('categories').get(id4);

      // Actives untouched.
      expect(c1?.sortOrder).toBe(a1Before);
      expect(c2?.sortOrder).toBe(a2Before);

      // Archived numbered from 2.
      expect(c4?.sortOrder).toBe(2);
      expect(c3?.sortOrder).toBe(3);
    });
  });
});