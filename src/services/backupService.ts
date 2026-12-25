import { db } from '../db/database';
import type {
  Tag,
  Budget,
  Category,
  Currency,
  Debt,
  DebtPayment,
  FinancialEvent,
  FinancialPlan,
  Person,
  PlanPayment,
  PlanTemplate,
  RecurringTransaction,
  Setting,
  Wallet,
} from '../db/types';
import { ValidationError } from '../db/errors';
import { runInTransaction, runInReadTransaction } from '../db/transaction';
import {
  computeBackupIntegrity,
  verifyBackupIntegrity,
  type BackupIntegrity,
} from './backupIntegrity';
import { assertBackupRows } from './backupRows';
import { SETTINGS_KEYS } from './settingsService';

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
  /**
   * 2.11.0 §5 — جدول الميزانية الشهرية (ع5.3). ملفات ≤ 2.10.0 لا تحمل
   * المفتاح؛ validateBackup يطبّعه إلى [] ويقبل الملف (أمان خلفي بعقد
   * ع12 نفسه)، والتصدير الجديد يضمّه دائماً حتى لو فارغاً.
   */
  budgets: Budget[];
  /**
   * 2.15.0 §3.5 — جدول القوالب الخاصة للخطط (ع2). ملفات ≤ 2.14.0 لا
   * تحمل المفتاح؛ validateBackup يطبّعه إلى [] ويقبل الملف (نمط
   * budgets نفسه)، والتصدير الجديد يضمّه دائماً حتى لو فارغاً.
   */
  planTemplates: PlanTemplate[];
  /**
   * 2.20.0 §8.4 — جدول الوسوم (البند 9). ملفات ≤ 2.19.0 لا تحمل
   * المفتاح؛ validateBackup يطبّعه إلى [] ويقبل الملف (نمط budgets
   * نفسه)، والتصدير الجديد يضمّه دائماً حتى لو فارغاً.
   */
  tags: Tag[];
  /**
   * 2.17.0 §5.4 — جدول القواعد المتكررة (ع1). ملفات ≤ 2.16.0 لا تحمل
   * المفتاح؛ validateBackup يطبّعه إلى [] ويقبل الملف (نمط budgets
   * نفسه)، والتصدير الجديد يضمّه دائماً حتى لو فارغاً.
   */
  recurringTransactions: RecurringTransaction[];
}

export interface BackupFile {
  appVersion: string;
  schemaVersion: number;
  /** ISO 8601 timestamp. */
  exportedAt: string;
  encrypted: boolean;
  data: BackupData;
  /**
   * بصمة تحقق اختيارية (مغلق ع10 — 03 §3): تُحسب عند التصدير وتُفحص
   * عند الاستيراد. الملفات الأقدم بلا هذا الحقل تمر بلا فحص.
   */
  integrity?: BackupIntegrity;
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
  // ع10: القراءة داخل معاملة قراءة واحدة — لحظة تماسك واحدة مضمونة.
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
    budgets,
    planTemplates,
    recurringTransactions,
    tags,  ] = await runInReadTransaction(async () =>
    Promise.all([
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
      db.table('budgets').toArray(),
      db.table('planTemplates').toArray(),
      db.table('recurringTransactions').toArray(),
      db.table('tags').toArray(),
    ]),
  );

  const backup: Omit<BackupFile, 'integrity'> = {
    appVersion: BACKUP_APP_VERSION,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    encrypted: false,
    data: {
      currencies,
      wallets,
      categories,
      people,
      // لا تُصدَّر بصمة الـPIN داخل ملف غير مشفّر، ولا حالة محاولات
      // الدخول — الانتظار المتصاعد متعلق بجهازه وحده (الجولة 3).
      settings: settings.filter(
        (r) =>
          r.key !== SETTINGS_KEYS.APP_LOCK_ENABLED &&
          r.key !== SETTINGS_KEYS.APP_LOCK_HASH &&
          r.key !== SETTINGS_KEYS.APP_LOCK_ATTEMPTS,
      ),
      financialEvents,
      debts,
      debtPayments,
      financialPlans,
      planPayments,
      budgets,
      planTemplates,
      recurringTransactions,
      tags,
    },
  };

  // ع10: بصمة داخلية تفحصها آلية الاستيراد (الملفات الأقدم بلا الحقل تمر).
  const integrity = await computeBackupIntegrity(backup);
  return { ...backup, integrity };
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
  // ع2: العلم true يعني «جاء من ملف مشفّر» بعد فك التشفير — مسموح.
  // فك التشفير نفسه في backupCrypto قبل وصول الكائن إلى هنا.
  if (
    obj.integrity !== undefined &&
    (obj.integrity === null || typeof obj.integrity !== 'object')
  ) {
    throw new ValidationError('Backup integrity field must be an object.');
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

  // 2.11.0 §5 — budgets اختياري للملفات القديمة (≤ 2.10.0 بلا المفتاح):
  // غيابه يُقبل ويُطبَّع إلى []، ووجوده بغير مصفوفة يُرفض.
  if (
    data.budgets !== undefined &&
    data.budgets !== null &&
    !Array.isArray(data.budgets)
  ) {
    throw new ValidationError('Backup data.budgets must be an array.');
  }

  // 2.15.0 §3.5 — planTemplates اختياري للملفات القديمة (≤ 2.14.0
  // بلا المفتاح): غيابه يُقبل ويُطبَّع إلى []، ووجوده بغير مصفوفة يُرفض.
  if (
    data.planTemplates !== undefined &&
    data.planTemplates !== null &&
    !Array.isArray(data.planTemplates)
  ) {
    throw new ValidationError(
      'Backup data.planTemplates must be an array.',
    );
  }

  // 2.17.0 §5.4 — recurringTransactions اختياري للملفات القديمة
  // (≤ 2.16.0 بلا المفتاح): غيابه يُقبل ويُطبَّع إلى []، ووجوده
  // بغير مصفوفة يُرفض.
  if (
    data.recurringTransactions !== undefined &&
    data.recurringTransactions !== null &&
    !Array.isArray(data.recurringTransactions)
  ) {
    throw new ValidationError(
      'Backup data.recurringTransactions must be an array.',
    );
  }

  // 2.20.0 §8.4 — tags اختياري للملفات القديمة (≤ 2.19.0 بلا المفتاح):
  // غيابه يُقبل ويُطبَّع إلى []، ووجوده بغير مصفوفة يُرفض.
  if (data.tags !== undefined && data.tags !== null && !Array.isArray(data.tags)) {
    throw new ValidationError('Backup data.tags must be an array.');
  }

  return {
    appVersion: obj.appVersion,
    schemaVersion: obj.schemaVersion,
    exportedAt: obj.exportedAt,
    encrypted: obj.encrypted,
    integrity:
      obj.integrity !== undefined
        ? (obj.integrity as BackupIntegrity)
        : undefined,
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
      budgets: (data.budgets ?? []) as Budget[],
      planTemplates: (data.planTemplates ?? []) as PlanTemplate[],
      recurringTransactions: (data.recurringTransactions ??
        []) as RecurringTransaction[],
      tags: (data.tags ?? []) as Tag[],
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

/* ---------- Legacy normalization (مغلق ع12 — 03 §4) ---------- */

/**
 * تطبيع الحقول الناقصة في نسخ من إصدار أقدم (schemaVersion = 1):
 * الأعلام الثنائية ← false، sortOrder ← 0، وcurrencyId ناقص في الديون
 * والخطط ← العملة الأساسية أو الوحيدة. الحقول الموجودة لا تُمسّ، والحقول
 * غير المعروفة تمر كما هي (أمان أمامي داخل المخطط نفسه). عملية لا
 * تُغيّر شيئاً في نسخة كاملة الحقول — تُطبَّق دائماً قبل الاستيراد.
 */
export function upgradeLegacyBackup(backup: BackupFile): BackupFile {
  const d = backup.data;
  const fallbackCurrencyId =
    d.currencies.find((c) => c.isPrimary === true)?.id ??
    (d.currencies.length === 1 ? d.currencies[0].id : undefined);

  return {
    ...backup,
    data: {
      currencies: d.currencies.map((c) => ({
        ...c,
        isArchived: c.isArchived ?? false,
        isPrimary: c.isPrimary ?? false,
        sortOrder: c.sortOrder ?? 0,
      })),
      wallets: d.wallets.map((w) => ({
        ...w,
        allowNegative: w.allowNegative ?? false,
        isArchived: w.isArchived ?? false,
        sortOrder: w.sortOrder ?? 0,
      })),
      categories: d.categories.map((c) => ({
        ...c,
        isArchived: c.isArchived ?? false,
        sortOrder: c.sortOrder ?? 0,
      })),
      people: d.people.map((p) => ({
        ...p,
        isArchived: p.isArchived ?? false,
      })),
      settings: d.settings,
      financialEvents: d.financialEvents,
      debts: d.debts.map((debt) => ({
        ...debt,
        isArchived: debt.isArchived ?? false,
        currencyId: debt.currencyId ?? fallbackCurrencyId,
      })),
      debtPayments: d.debtPayments,
      financialPlans: d.financialPlans.map((plan) => ({
        ...plan,
        isArchived: plan.isArchived ?? false,
        currencyId: plan.currencyId ?? fallbackCurrencyId,
      })),
      planPayments: d.planPayments.map((pp) => ({
        ...pp,
        isDeferred: pp.isDeferred ?? false,
      })),
      // 2.11.0 §5 — ملفات ≤ 2.10.0 بلا المفتاح تُطبَّع إلى []؛
      // المصفوفة الموجودة تمر كما هي (لا أعلام ثنائية في Budget).
      budgets: d.budgets ?? [],
      // 2.15.0 §3.5 — ملفات ≤ 2.14.0 بلا المفتاح تُطبَّع إلى []؛
      // المصفوفة الموجودة تمر كما هي (نمط budgets نفسه).
      planTemplates: d.planTemplates ?? [],
      // 2.17.0 §5.4 — ملفات ≤ 2.16.0 بلا المفتاح تُطبَّع إلى []؛
      // المصفوفة الموجودة تمر كما هي (نمط budgets نفسه).
      recurringTransactions: d.recurringTransactions ?? [],
      tags: d.tags ?? [],
    },
  };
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
  const validated = validateBackup(input);
  // ع10: فحص البصمة قبل أي كتابة — تلف أو تعديل = رفض بلا تغيير.
  await verifyBackupIntegrity(validated);
  // ع12: استكمال حقول النسخ الأقدم في الذاكرة (لا يمس النسخ الكاملة).
  const backup = upgradeLegacyBackup(validated);
  const d = backup.data;
  assertBackupRows(d);
  const isLockKey = (k: string) =>
    k === SETTINGS_KEYS.APP_LOCK_ENABLED ||
    k === SETTINGS_KEYS.APP_LOCK_HASH ||
    k === SETTINGS_KEYS.APP_LOCK_ATTEMPTS;

    await runInTransaction(async () => {
      // Clear in a safe order; foreign keys are not enforced by Dexie,
      // but clearing children first avoids any surprise.
      await db.table('budgets').clear();
      await db.table('planTemplates').clear();
      await db.table('recurringTransactions').clear();
      await db.table('tags').clear();
      await db.table('planPayments').clear();
    await db.table('debtPayments').clear();
    await db.table('financialEvents').clear();
    await db.table('financialPlans').clear();
    await db.table('debts').clear();
    await db.table('categories').clear();
    await db.table('wallets').clear();
    await db.table('currencies').clear();
    await db.table('people').clear();
    // قفل الجهاز لا يأتي من الملف: أبقِ المحلي.
    const localLock = (await db.table('settings').toArray()).filter((r) => isLockKey(r.key));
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
    const settings = [...d.settings.filter((r) => !isLockKey(r.key)), ...localLock];
    if (settings.length > 0) {
      await db.table('settings').bulkAdd(settings);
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
    // 2.11.0 §5 — بعد categories (الأبناء قبل الآباء عكساً في المسح،
    // والآباء قبل الأبناء في الإدخال).
    if (d.budgets.length > 0) {
      await db.table('budgets').bulkAdd(d.budgets);
    }
    // 2.15.0 §3.5 — القوالب الخاصة بلا مراجع خارجية، آخر الإدخال.
    if (d.planTemplates.length > 0) {
      await db.table('planTemplates').bulkAdd(d.planTemplates);
    }
    // 2.17.0 §5.4 — القواعد المتكررة بلا مراجع خارجية، آخر الإدخال.
    if (d.recurringTransactions.length > 0) {
      await db.table('recurringTransactions').bulkAdd(
        d.recurringTransactions,
      );
    }
    // 2.20.0 §8.4 — الوسوم بلا مراجع خارجية، آخر الإدخال.
    if (d.tags.length > 0) {
      await db.table('tags').bulkAdd(d.tags);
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
    budgets: d.budgets.length,
    planTemplates: d.planTemplates.length,
    recurringTransactions: d.recurringTransactions.length,
    tags: d.tags.length,
  };
}