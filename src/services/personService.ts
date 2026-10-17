import { db } from '../db/database';
import type { Person } from '../db/types';
import {
  ArchivedEntityError,
  ValidationError,
} from '../db/errors';
import { runInTransaction } from '../db/transaction';

/**
 * Creates a person.
 * Reference: 03 §3.4, 01 §11.3
 */
export async function createPerson(input: {
  name: string;
}): Promise<number> {
  if (!input.name.trim()) {
    throw new ValidationError('Person name is required.');
  }

  const now = Date.now();

  const id = await db.table('people').add({
    name: input.name.trim(),
    isArchived: false,
    createdAt: now,
    updatedAt: now,
  });

  return id as number;
}

/**
 * Updates a person's name.
 * Reference: 03 §3.4, 01 §11.3
 */
export async function updatePerson(
  id: number,
  patch: Partial<Pick<Person, 'name'>>,
): Promise<void> {
  const existing = await db.table('people').get(id);
  if (!existing) {
    throw new ValidationError(`Person ${id} not found.`);
  }

  if (patch.name !== undefined && !patch.name.trim()) {
    throw new ValidationError('Person name is required.');
  }

  const next: Partial<Person> = { updatedAt: Date.now() };
  if (patch.name !== undefined) next.name = patch.name.trim();

  await db.table('people').update(id, next);
}

export async function archivePerson(id: number): Promise<void> {
  const existing = await db.table('people').get(id);
  if (!existing) {
    throw new ValidationError(`Person ${id} not found.`);
  }

  await db.table('people').update(id, {
    isArchived: true,
    updatedAt: Date.now(),
  });
}

export async function unarchivePerson(id: number): Promise<void> {
  await db.table('people').update(id, {
    isArchived: false,
    updatedAt: Date.now(),
  });
}

/**
 * Deletes a person. Rejected if linked to any debt.
 * Reference: 01 §11.3, 03 §6.8
 */
export async function deletePerson(id: number): Promise<void> {
  const existing = await db.table('people').get(id);
  if (!existing) {
    throw new ValidationError(`Person ${id} not found.`);
  }

  await runInTransaction(async () => {
    const debtCount = await db
      .table('debts')
      .where('personId')
      .equals(id)
      .count();

    if (debtCount > 0) {
      throw new ArchivedEntityError(
        'Cannot delete person: they have debts. Archive instead.',
      );
    }

    await db.table('people').delete(id);
  });
}

/**
 * Lists people sorted alphabetically by name.
 * Reference: 01 §11.3, 03 §3.4
 */
export async function listPeople(): Promise<Person[]> {
  const all = await db.table('people').toArray();
  return all.sort((a, b) =>
    a.name.localeCompare(b.name, 'ar'),
  );
}

export async function listActivePeople(): Promise<Person[]> {
  const all = await db
    .table('people')
    .filter((p) => !p.isArchived)
    .toArray();
  return all.sort((a, b) =>
    a.name.localeCompare(b.name, 'ar'),
  );
}