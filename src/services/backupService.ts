import { db } from '../db/database';
import type {
  Category,
  Currency,
  Debt,
  DebtPayment,
  FinancialEvent,
  FinancialPlan,
  Person,
  PlanPayment,
  Setting,
  Wallet,
} from '../db/types';
import { ValidationError } from '../db/errors';
import { runInTransaction } from '../db/transaction';

/* ---------- Constants ---------- */

/** إصدار التطبيق الجاري، يُحقن من package.json عبر vite.config.ts. */
export const BACKUP_APP_VERSION = __APP_VERSION__;
export const BACKUP_SCHEMA_VERSION = 1;

/** الحد الأقصى لحجم ملف النسخة الاحتياطية المستورَد (المواصفة 03 §7.6). */
export const MAX_BACKUP_FILE_BYTES = 100 * 1024 * 1024;

/* ---------- Types ---------- */

export interface BackupData {
  currencies: Currency[];
  wallets: Wallet[];
  categories: Category[];
  people: Person[];
  settings: Setting[];
  financialEvents: FinancialEvent[];
  debts: Debt[];
  debtPayments: DebtPayment[];
  financialPlans: FinancialPlan[];
  planPayments: PlanPayment[];
}

export interface BackupFile {
  appVersion: string;
  schemaVersion: number;
  /** ISO 8601 timestamp. */
  exportedAt: string;
  encrypted: boolean;
  data: BackupData;
}

/* ---------- Export ---------- */

/**
 * Exports all application data to a serializable object.
 * The result can be stringified to JSON and stored as a file.
 *
 * `isPreRestore` marks the export as an automatic safety copy created
 * right before a full restore (المواصفة 03 §6.12/§7.6). It does not
 * change the file shape today; the caller picks the download name
 * (`financial-backup-pre-restore-…….json`). The flag is kept explicit
 * so a future pre-restore field lands in one place.
 */
export async function exportBackup(
  isPreRestore = false,
): Promise<BackupFile> {
  void isPreRestore; // محجوز اليوم للسياق؛ يُستخدم عند أول حقل خاص بنسخة الأمان.
  const [
    currencies,
    wallets,
    categories,
    people,
    settings,
    financialEvents,
    debts,
    debtPayments,
    financialPlans,
    planPayments,
  ] = await Promise.all([
    db.table('currencies').toArray(),
    db.table('wallets').toArray(),
    db.table('categories').toArray(),
    db.table('people').toArray(),
    db.table('settings').toArray(),
    db.table('financialEvents').toArray(),
    db.table('debts').toArray(),
    db.table('debtPayments').toArray(),
    db.table('financialPlans').toArray(),
    db.table('planPayments').toArray(),
  ]);

  return {
    appVersion: BACKUP_APP_VERSION,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    encrypted: false,
    data: {
      currencies,
      wallets,
      categories,
      people,
      settings,
      financialEvents,
      debts,
      debtPayments,
      financialPlans,
      planPayments,
    },
  };
}

/* ---------- Validation ---------- */

const REQUIRED_TABLES: Array<keyof BackupData> = [
  'currencies',
  'wallets',
  'categories',
  'people',
  'settings',
  'financialEvents',
  'debts',
  'debtPayments',
  'financialPlans',
  'planPayments',
];

/**
 * Validates the shape of an unknown object as a BackupFile.
 * Throws ValidationError when the object is not a well-formed backup.
 * Does NOT check referential integrity; only structural shape.
 */
export function validateBackup(input: unknown): BackupFile {
  if (input === null || typeof input !== 'object') {
    throw new ValidationError('Backup must be an object.');
  }

  const obj = input as Record<string, unknown>;

  if (typeof obj.appVersion !== 'string') {
    throw new ValidationError('Backup is missing appVersion.');
  }
  if (typeof obj.schemaVersion !== 'number') {
    throw new ValidationError('Backup is missing schemaVersion.');
  }
  if (obj.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    throw new ValidationError(
      `Unsupported schema version: ${obj.schemaVersion}. Expected ${BACKUP_SCHEMA_VERSION}.`,
    );
  }
  if (typeof obj.exportedAt !== 'string') {
    throw new ValidationError('Backup is missing exportedAt.');
  }
  if (typeof obj.encrypted !== 'boolean') {
    throw new ValidationError('Backup is missing encrypted flag.');
  }
  if (obj.encrypted === true) {
    throw new ValidationError(
      'Encrypted backups are not supported yet.',
    );
  }
  if (obj.data === null || typeof obj.data !== 'object') {
    throw new ValidationError('Backup is missing data object.');
  }

  const data = obj.data as Record<string, unknown>;

  for (const table of REQUIRED_TABLES) {
    const rows = data[table];
    if (!Array.isArray(rows)) {
      throw new ValidationError(
        `Backup data.${table} must be an array.`,
      );
    }
  }

  return {
    appVersion: obj.appVersion,
    schemaVersion: obj.schemaVersion,
    exportedAt: obj.exportedAt,
    encrypted: obj.encrypted,
    data: {
      currencies: data.currencies as Currency[],
      wallets: data.wallets as Wallet[],
      categories: data.categories as Category[],
      people: data.people as Person[],
      settings: data.settings as Setting[],
      financialEvents: data.financialEvents as FinancialEvent[],
      debts: data.debts as Debt[],
      debtPayments: data.debtPayments as DebtPayment[],
      financialPlans: data.financialPlans as FinancialPlan[],
      planPayments: data.planPayments as PlanPayment[],
    },
  };
}

/* ---------- Version comparison ---------- */

export type BackupVersionRelation = 'older' | 'same' | 'newer';

/**
 * يقارن إصدار ملف النسخة الاحتياطية (appVersion) بإصدار التطبيق الجاري
 * على نمط semver مبسّط (أجزاء رقمية تفصلها النقط). أي جزء غير رقمي
 * يُقرأ صفراً حتى لا تتوقف المقارنة على صيغة غير متوقعة.
 * القاعدة من 02 §4.6.6: إصدار أحدث = رفض (63)، أقدم = تحذير (62).
 */
export function compareBackupVersion(
  fileVersion: string,
  currentVersion: string,
): BackupVersionRelation {
  const parts = (v: string): number[] =>
    v.split('.').map((p) => {
      const n = parseInt(p, 10);
      return Number.isNaN(n) ? 0 : n;
    });

  const a = parts(fileVersion);
  const b = parts(currentVersion);
  const len = Math.max(a.length, b.length);

  for (let i = 0; i < len; i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av > bv) return 'newer';
    if (av < bv) return 'older';
  }
  return 'same';
}

/* ---------- Import ---------- */

/**
 * Restores from a backup object.
 * Replaces all existing data atomically:
 *   1. Validate the backup shape.
 *   2. Clear every table.
 *   3. Bulk-insert the backup rows (preserving explicit ids).
 *
 * A partial import cannot occur: any error rolls back the entire
 * transaction, leaving the database unchanged.
 */
export async function importBackup(input: unknown): Promise<void> {
  const backup = validateBackup(input);
  const d = backup.data;

  await runInTransaction(async () => {
    // Clear in a safe order; foreign keys are not enforced by Dexie,
    // but clearing children first avoids any surprise.
    await db.table('planPayments').clear();
    await db.table('debtPayments').clear();
    await db.table('financialEvents').clear();
    await db.table('financialPlans').clear();
    await db.table('debts').clear();
    await db.table('categories').clear();
    await db.table('wallets').clear();
    await db.table('currencies').clear();
    await db.table('people').clear();
    await db.table('settings').clear();

    // Re-insert rows. Each row carries its original `id` (or `key`
    // for settings), so references remain valid.
    if (d.currencies.length > 0) {
      await db.table('currencies').bulkAdd(d.currencies);
    }
    if (d.wallets.length > 0) {
      await db.table('wallets').bulkAdd(d.wallets);
    }
    if (d.categories.length > 0) {
      await db.table('categories').bulkAdd(d.categories);
    }
    if (d.people.length > 0) {
      await db.table('people').bulkAdd(d.people);
    }
    if (d.settings.length > 0) {
      await db.table('settings').bulkAdd(d.settings);
    }
    if (d.financialEvents.length > 0) {
      await db.table('financialEvents').bulkAdd(d.financialEvents);
    }
    if (d.debts.length > 0) {
      await db.table('debts').bulkAdd(d.debts);
    }
    if (d.debtPayments.length > 0) {
      await db.table('debtPayments').bulkAdd(d.debtPayments);
    }
    if (d.financialPlans.length > 0) {
      await db.table('financialPlans').bulkAdd(d.financialPlans);
    }
    if (d.planPayments.length > 0) {
      await db.table('planPayments').bulkAdd(d.planPayments);
    }
  });
}

/* ---------- Convenience ---------- */

/**
 * Serialize the backup to a JSON string (pretty-printed).
 */
export function backupToJson(backup: BackupFile): string {
  return JSON.stringify(backup, null, 2);
}

/**
 * Parse a JSON string and validate it as a BackupFile.
 */
export function parseBackupJson(json: string): BackupFile {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new ValidationError('Backup file is not valid JSON.');
  }
  return validateBackup(parsed);
}

/**
 * Returns lightweight counts for a backup, useful for preview before
 * import.
 */
export function getBackupCounts(backup: BackupFile): Record<
  keyof BackupData,
  number
> {
  const d = backup.data;
  return {
    currencies: d.currencies.length,
    wallets: d.wallets.length,
    categories: d.categories.length,
    people: d.people.length,
    settings: d.settings.length,
    financialEvents: d.financialEvents.length,
    debts: d.debts.length,
    debtPayments: d.debtPayments.length,
    financialPlans: d.financialPlans.length,
    planPayments: d.planPayments.length,
  };
}