import { db } from './database';

/**
 * Executes a composite database operation atomically.
 * Reference: 03 §6.12, §6.16.
 *
 * Note: `db.transaction` has a complex overloaded signature that causes
 * TypeScript to fail with TS2589 (excessively deep type instantiation)
 * when the tables parameter is dynamic. We cast the method to a simple
 * callable signature to bypass this known Dexie typing limitation.
 * Runtime behavior is unchanged.
 */
type TransactionFn = <T>(
  mode: 'r' | 'rw',
  tables: unknown,
  fn: () => Promise<T>
) => Promise<T>;

export async function runInTransaction<T>(
  fn: () => Promise<T>
): Promise<T> {
  const tx = db.transaction.bind(db) as unknown as TransactionFn;
  return tx('rw', db.tables, fn);
}