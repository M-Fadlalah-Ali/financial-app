import { db } from '../db/database';
import type { Category, CategoryType } from '../db/types';
import {
  ArchivedEntityError,
  ValidationError,
} from '../db/errors';
import { runInTransaction } from '../db/transaction';

const ALLOWED_TYPES: CategoryType[] = ['INCOME', 'EXPENSE', 'BOTH'];

/**
 * Creates a category.
 * Reference: 03 §3.3, 01 §11.1
 */
export async function createCategory(input: {
  name: string;
  type: CategoryType;
  icon?: string;
  color?: string;
}): Promise<number> {
  if (!input.name.trim()) {
    throw new ValidationError('Category name is required.');
  }
  if (!ALLOWED_TYPES.includes(input.type)) {
    throw new ValidationError(`Invalid category type: ${input.type}`);
  }

  const now = Date.now();

  const maxSort = await db
    .table('categories')
    .where('type')
    .equals(input.type)
    .sortBy('sortOrder')
    .then((rows) => rows[rows.length - 1]);

  const nextSortOrder = maxSort ? maxSort.sortOrder + 1 : 0;

  const id = await db.table('categories').add({
    name: input.name.trim(),
    icon: input.icon,
    color: input.color,
    type: input.type,
    isArchived: false,
    sortOrder: nextSortOrder,
    createdAt: now,
    updatedAt: now,
  });

  return id as number;
}

/**
 * Updates a category's descriptive fields.
 * The type can only be widened to BOTH; it cannot be flipped or narrowed.
 * Reference: 03 §3.3, 01 §11.1
 */
export async function updateCategory(
  id: number,
  patch: Partial<
    Pick<Category, 'name' | 'icon' | 'color' | 'type'>
  >,
): Promise<void> {
  const existing = await db.table('categories').get(id);
  if (!existing) {
    throw new ValidationError(`Category ${id} not found.`);
  }

  if (patch.type !== undefined && patch.type !== existing.type) {
    const isWidening =
      (existing.type === 'INCOME' || existing.type === 'EXPENSE') &&
      patch.type === 'BOTH';

    if (!isWidening) {
      throw new ValidationError(
        `Cannot change category type from ${existing.type} to ${patch.type}.`,
      );
    }
  }

  await db.table('categories').update(id, {
    ...patch,
    updatedAt: Date.now(),
  });
}

/**
 * Archives a category.
 * Reference: 01 §11.1, 03 §6.7
 */
export async function archiveCategory(id: number): Promise<void> {
  const existing = await db.table('categories').get(id);
  if (!existing) {
    throw new ValidationError(`Category ${id} not found.`);
  }

  await db.table('categories').update(id, {
    isArchived: true,
    updatedAt: Date.now(),
  });
}

export async function unarchiveCategory(id: number): Promise<void> {
  await db.table('categories').update(id, {
    isArchived: false,
    updatedAt: Date.now(),
  });
}

/**
 * Deletes a category. Rejected if used by any event.
 * Reference: 01 §11.1, 03 §6.8
 */
export async function deleteCategory(id: number): Promise<void> {
  const existing = await db.table('categories').get(id);
  if (!existing) {
    throw new ValidationError(`Category ${id} not found.`);
  }

  await runInTransaction(async () => {
    const usedCount = await db
      .table('financialEvents')
      .where('categoryId')
      .equals(id)
      .count();

    if (usedCount > 0) {
      throw new ArchivedEntityError(
        'Cannot delete category: it is used by events. Archive it instead.',
      );
    }

    // 2.11.0 §2 — حرس جديد: تصنيف له ميزانية لا يُحذف حتى لو لم
    // تستعمله حركات، حتى لا يعلق مرجع الميزانية معلقاً.
    const budgetCount = await db
      .table('budgets')
      .where('categoryId')
      .equals(id)
      .count();

    if (budgetCount > 0) {
      throw new ArchivedEntityError(
        'Cannot delete category: it is used by events or budgets. Archive it instead.',
      );
    }

    await db.table('categories').delete(id);
  });
}

export async function listCategories(): Promise<Category[]> {
  return db.table('categories').toArray();
}

export async function listActiveCategoriesByType(
  type: CategoryType,
): Promise<Category[]> {
  return db
    .table('categories')
    .where('type')
    .equals(type)
    .and((c) => !c.isArchived)
    .sortBy('sortOrder');
}

/**
 * Reorders categories of a given type. sortOrder is local to each type.
 * Reference: 01 §11.1, 03 §3.3
 */
/**
 * Reorders categories of a given type.
 * - 'active': active categories get 0, 1, 2…; archived of the same
 *   type are renumbered after.
 * - 'archived': archived categories of the same type are numbered
 *   starting from (max active sortOrder of the same type + 1).
 * - 'all': all categories of the same type get 0, 1, 2…
 * Non-matching ids in `orderedIds` (different type) are skipped but
 * still consume an array index. The UI never sends mixed types.
 * Reference: 01 §11.1, 03 §3.3
 */
export async function reorderCategoriesByType(
  type: CategoryType,
  orderedIds: number[],
  mode: 'active' | 'archived' | 'all',
): Promise<void> {
  if (orderedIds.length === 0) return;

  const now = Date.now();

  await runInTransaction(async () => {
    const allOfType = await db
      .table('categories')
      .where('type')
      .equals(type)
      .toArray();

    if (mode === 'archived') {
      const activeMax = allOfType
        .filter((c) => !c.isArchived)
        .reduce((max, c) => Math.max(max, c.sortOrder), -1);
      let i = activeMax + 1;
      for (const id of orderedIds) {
        const existing = await db.table('categories').get(id);
        if (!existing || existing.type !== type) continue;
        await db.table('categories').update(id, {
          sortOrder: i,
          updatedAt: now,
        });
        i += 1;
      }
      return;
    }

    if (mode === 'active') {
      let i = 0;
      for (const id of orderedIds) {
        const existing = await db.table('categories').get(id);
        if (!existing || existing.type !== type) continue;
        await db.table('categories').update(id, {
          sortOrder: i,
          updatedAt: now,
        });
        i += 1;
      }
      const activeCount = i;
      const archived = allOfType
        .filter((c) => c.isArchived)
        .sort((a, b) => a.sortOrder - b.sortOrder);
      let j = activeCount;
      for (const c of archived) {
        await db.table('categories').update(c.id, {
          sortOrder: j,
          updatedAt: now,
        });
        j += 1;
      }
      return;
    }

    // 'all'
    for (let i = 0; i < orderedIds.length; i += 1) {
      const existing = await db.table('categories').get(orderedIds[i]);
      if (!existing || existing.type !== type) continue;
      await db.table('categories').update(orderedIds[i], {
        sortOrder: i,
        updatedAt: now,
      });
    }
  });
}