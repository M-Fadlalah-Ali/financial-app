import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../src/db/database';
import { ValidationError } from '../../src/db/errors';
import {
  BACKUP_APP_VERSION,
  BACKUP_SCHEMA_VERSION,
  backupToJson,
  compareBackupVersion,
  exportBackup,
  getBackupCounts,
  importBackup,
  parseBackupJson,
  validateBackup,
} from '../../src/services/backupService';
import { createCategory } from '../../src/services/categoryService';
import { createCurrency } from '../../src/services/currencyService';
import { createPerson } from '../../src/services/personService';
import {
  reorderCurrencies,
} from '../../src/services/currencyService';
import { createWallet } from '../../src/services/walletService';
import { SETTINGS_KEYS } from '../../src/services/settingsService';

/* ---------- Fixture ---------- */

async function seed(): Promise<{
  usdId: number;
  eurId: number;
  walletId: number;
  categoryId: number;
  personId: number;
}> {
  const usdId = await createCurrency({
    name: 'USD',
    code: 'USD',
    decimalPlaces: 2,
  });
  const eurId = await createCurrency({
    name: 'EUR',
    code: 'EUR',
    decimalPlaces: 2,
  });
  // Make USD primary (first in order).
  await reorderCurrencies([usdId, eurId], 'all');

  const walletId = await createWallet({
    name: 'Main',
    currencyId: usdId,
    initialBalance: 1000,
  });

  const categoryId = await createCategory({
    name: 'Food',
    type: 'EXPENSE',
  });

  const personId = await createPerson({ name: 'Ali' });

  return { usdId, eurId, walletId, categoryId, personId };
}

/* ---------- Export ---------- */

describe('exportBackup — A14', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('produces a backup with the expected metadata', async () => {
    await seed();
    const backup = await exportBackup();
    expect(backup.appVersion).toBe(BACKUP_APP_VERSION);
    expect(backup.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);
    expect(backup.encrypted).toBe(false);
    expect(typeof backup.exportedAt).toBe('string');
  });

  it('includes all rows from all tables', async () => {
    const f = await seed();
    const backup = await exportBackup();

    expect(backup.data.currencies).toHaveLength(2);
    expect(backup.data.wallets).toHaveLength(1);
    expect(backup.data.categories).toHaveLength(1);
    expect(backup.data.people).toHaveLength(1);
    // wallet creation added an INITIAL_BALANCE event.
    expect(backup.data.financialEvents.length).toBeGreaterThanOrEqual(1);
    expect(backup.data.debts).toHaveLength(0);
    expect(backup.data.debtPayments).toHaveLength(0);
    expect(backup.data.financialPlans).toHaveLength(0);
    expect(backup.data.planPayments).toHaveLength(0);

    void f;
  });

  it('serializes to JSON and back', async () => {
    await seed();
    const original = await exportBackup();
    const json = backupToJson(original);
    const parsed = parseBackupJson(json);

    expect(parsed.appVersion).toBe(original.appVersion);
    expect(parsed.schemaVersion).toBe(original.schemaVersion);
    expect(parsed.data.currencies.length).toBe(
      original.data.currencies.length,
    );
  });

  it('returns per-table counts', async () => {
    await seed();
    const backup = await exportBackup();
    const counts = getBackupCounts(backup);
    expect(counts.currencies).toBe(2);
    expect(counts.wallets).toBe(1);
    expect(counts.categories).toBe(1);
    expect(counts.people).toBe(1);
  });
});

/* ---------- Validation ---------- */

describe('validateBackup — A14', () => {
  it('rejects non-object input', () => {
    expect(() => validateBackup(null)).toThrow(ValidationError);
    expect(() => validateBackup('string')).toThrow(ValidationError);
    expect(() => validateBackup(42)).toThrow(ValidationError);
  });

  it('rejects missing appVersion', () => {
    expect(() =>
      validateBackup({
        schemaVersion: 1,
        exportedAt: '2026-10-07T00:00:00.000Z',
        encrypted: false,
        data: {},
      }),
    ).toThrow(ValidationError);
  });

  it('rejects wrong schemaVersion', () => {
    expect(() =>
      validateBackup({
        appVersion: '2.7.1',
        schemaVersion: 99,
        exportedAt: '2026-10-07T00:00:00.000Z',
        encrypted: false,
        data: {},
      }),
    ).toThrow(ValidationError);
  });

  it('accepts encrypted flag (ع2: يعني «جاء من ملف مشفّر» بعد الفك)', () => {
    // العلم true صار مدعوماً منذ 2.9.0 — التشفير نفسه في backupCrypto.
    const backup = validateBackup({
      appVersion: '2.9.0',
      schemaVersion: 1,
      exportedAt: '2026-10-07T00:00:00.000Z',
      encrypted: true,
      data: {
        currencies: [],
        wallets: [],
        categories: [],
        people: [],
        settings: [],
        financialEvents: [],
        debts: [],
        debtPayments: [],
        financialPlans: [],
        planPayments: [],
      },
    });
    expect(backup.encrypted).toBe(true);
  });

  it('rejects missing data object', () => {
    expect(() =>
      validateBackup({
        appVersion: '2.7.1',
        schemaVersion: 1,
        exportedAt: '2026-10-07T00:00:00.000Z',
        encrypted: false,
      }),
    ).toThrow(ValidationError);
  });

  it('rejects a missing table', () => {
    expect(() =>
      validateBackup({
        appVersion: '2.7.1',
        schemaVersion: 1,
        exportedAt: '2026-10-07T00:00:00.000Z',
        encrypted: false,
        data: {
          currencies: [],
          wallets: [],
          categories: [],
          people: [],
          settings: [],
          financialEvents: [],
          debts: [],
          debtPayments: [],
          financialPlans: [],
          // planPayments missing
        },
      }),
    ).toThrow(ValidationError);
  });

  it('rejects a table that is not an array', () => {
    expect(() =>
      validateBackup({
        appVersion: '2.7.1',
        schemaVersion: 1,
        exportedAt: '2026-10-07T00:00:00.000Z',
        encrypted: false,
        data: {
          currencies: {},
          wallets: [],
          categories: [],
          people: [],
          settings: [],
          financialEvents: [],
          debts: [],
          debtPayments: [],
          financialPlans: [],
          planPayments: [],
        },
      }),
    ).toThrow(ValidationError);
  });

  it('accepts a well-formed empty backup', () => {
    const result = validateBackup({
      appVersion: '2.7.1',
      schemaVersion: 1,
      exportedAt: '2026-10-07T00:00:00.000Z',
      encrypted: false,
      data: {
        currencies: [],
        wallets: [],
        categories: [],
        people: [],
        settings: [],
        financialEvents: [],
        debts: [],
        debtPayments: [],
        financialPlans: [],
        planPayments: [],
      },
    });
    expect(result.schemaVersion).toBe(1);
  });

  it('parseBackupJson rejects invalid JSON', () => {
    expect(() => parseBackupJson('not json')).toThrow(ValidationError);
  });

  it('parseBackupJson rejects valid JSON that is not a backup', () => {
    expect(() =>
      parseBackupJson(JSON.stringify({ hello: 'world' })),
    ).toThrow(ValidationError);
  });
});

/* ---------- Import ---------- */

describe('importBackup — A14', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('imports a backup into an empty database', async () => {
    await seed();
    const backup = await exportBackup();

    await Promise.all(db.tables.map((table) => table.clear()));

    await importBackup(backup);

    expect(await db.table('currencies').count()).toBe(2);
    expect(await db.table('wallets').count()).toBe(1);
    expect(await db.table('categories').count()).toBe(1);
    expect(await db.table('people').count()).toBe(1);
  });

  it('replaces existing data', async () => {
    await seed();
    const backup = await exportBackup();

    // Add extra data that should be wiped.
    await createCurrency({
      name: 'GBP',
      code: 'GBP',
      decimalPlaces: 2,
    });
    await createPerson({ name: 'Sara' });

    await importBackup(backup);

    // Only the two currencies from the backup should remain.
    expect(await db.table('currencies').count()).toBe(2);
    expect(await db.table('people').count()).toBe(1);
  });

  it('preserves ids across round-trip', async () => {
    const f = await seed();
    const backup = await exportBackup();
    await Promise.all(db.tables.map((table) => table.clear()));
    await importBackup(backup);

    const currency = await db.table('currencies').get(f.usdId);
    expect(currency).toBeDefined();
    expect(currency?.code).toBe('USD');

    const wallet = await db.table('wallets').get(f.walletId);
    expect(wallet).toBeDefined();
    expect(wallet?.name).toBe('Main');
  });

  it('preserves the primary currency across round-trip', async () => {
    const f = await seed();
    const backup = await exportBackup();
    await Promise.all(db.tables.map((table) => table.clear()));
    await importBackup(backup);

    const usd = await db.table('currencies').get(f.usdId);
    expect(usd?.isPrimary).toBe(true);
    expect(usd?.primaryMarker).toBe(1);
  });

  it('preserves the initial balance marker across round-trip', async () => {
    const f = await seed();
    const backup = await exportBackup();
    await Promise.all(db.tables.map((table) => table.clear()));
    await importBackup(backup);

    const initial = await db
      .table('financialEvents')
      .where('initialBalanceMarker')
      .equals(f.walletId)
      .first();
    expect(initial).toBeDefined();
    expect(initial?.type).toBe('INITIAL_BALANCE');
  });

  it('restores settings', async () => {
    await seed();
    await db.table('settings').put({
      key: 'theme_mode',
      value: 'dark',
      updatedAt: Date.now(),
    });
    const backup = await exportBackup();
    await Promise.all(db.tables.map((table) => table.clear()));
    await importBackup(backup);

    const row = await db.table('settings').get('theme_mode');
    expect(row?.value).toBe('dark');
  });

  it('2.32.0: التصدير لا يحمل بصمة القفل — المفتاحان لا يسافران مع الملف', async () => {
    await seed();
    await db.table('settings').bulkPut([
      { key: SETTINGS_KEYS.APP_LOCK_ENABLED, value: 'true', updatedAt: Date.now() },
      { key: SETTINGS_KEYS.APP_LOCK_HASH, value: 'hash-local', updatedAt: Date.now() },
      { key: 'theme_mode', value: 'dark', updatedAt: Date.now() },
    ]);
    const backup = await exportBackup();
    const keys = backup.data.settings.map((r) => r.key);
    expect(keys).not.toContain(SETTINGS_KEYS.APP_LOCK_ENABLED);
    expect(keys).not.toContain(SETTINGS_KEYS.APP_LOCK_HASH);
    expect(keys).toContain('theme_mode');
  });

  it('2.32.0: الاستيراد لا يجلب قفل جهاز آخر — المحلي يبقى محلياً', async () => {
    await seed();
    await db.table('settings').bulkPut([
      { key: SETTINGS_KEYS.APP_LOCK_ENABLED, value: 'true', updatedAt: Date.now() },
      { key: SETTINGS_KEYS.APP_LOCK_HASH, value: 'hash-local', updatedAt: Date.now() },
    ]);
    // ملف من جهاز آخر يحمل قفلاً في إعداداته (بلا حقل بصمة — ملف قديم مقبول).
    const backup = await exportBackup();
    const { integrity: omitted, ...rest } = backup;
    void omitted;
    const crafted = {
      ...rest,
      data: {
        ...rest.data,
        settings: [
          ...rest.data.settings,
          { key: SETTINGS_KEYS.APP_LOCK_ENABLED, value: 'false', updatedAt: 1 },
          { key: SETTINGS_KEYS.APP_LOCK_HASH, value: 'hash-imported', updatedAt: 1 },
        ],
      },
    };
    await importBackup(crafted);
    const enabled = await db.table('settings').get(SETTINGS_KEYS.APP_LOCK_ENABLED);
    const hash = await db.table('settings').get(SETTINGS_KEYS.APP_LOCK_HASH);
    expect(enabled?.value).toBe('true');
    expect(hash?.value).toBe('hash-local');
  });

  it('rejects an invalid backup without altering existing data', async () => {
    await seed();
    const currencyCountBefore = await db.table('currencies').count();

    await expect(
      importBackup({ invalid: true }),
    ).rejects.toThrow(ValidationError);

    expect(await db.table('currencies').count()).toBe(currencyCountBefore);
  });

  it('handles import of an empty backup', async () => {
    await seed();
    const emptyBackup = {
      appVersion: '2.7.1',
      schemaVersion: 1,
      exportedAt: '2026-10-07T00:00:00.000Z',
      encrypted: false,
      data: {
        currencies: [],
        wallets: [],
        categories: [],
        people: [],
        settings: [],
        financialEvents: [],
        debts: [],
        debtPayments: [],
        financialPlans: [],
        planPayments: [],
      },
    };

    await importBackup(emptyBackup);

    expect(await db.table('currencies').count()).toBe(0);
    expect(await db.table('wallets').count()).toBe(0);
  });

  it('round-trips through JSON string', async () => {
    const f = await seed();
    const backup = await exportBackup();
    const json = backupToJson(backup);
    await Promise.all(db.tables.map((table) => table.clear()));

    const parsed = parseBackupJson(json);
    await importBackup(parsed);

    const wallet = await db.table('wallets').get(f.walletId);
    expect(wallet).toBeDefined();
    expect(wallet?.name).toBe('Main');
  });

  it('preserves financial events across round-trip', async () => {
    const f = await seed();
    const eventsBefore = await db.table('financialEvents').count();
    const backup = await exportBackup();
    await Promise.all(db.tables.map((table) => table.clear()));
    await importBackup(backup);

    const eventsAfter = await db.table('financialEvents').count();
    expect(eventsAfter).toBe(eventsBefore);

    void f;
  });
});

/* ---------- أ1: نسخة الأمان قبل الاستبدال + مقارنة الإصدارات ---------- */

describe('exportBackup(isPreRestore) — أ1', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('يعمل بنفس شكل الملف مع isPreRestore: true (تصدير، ثم مسح، ثم استيراد)', async () => {
    await seed();
    const safety = await exportBackup(true);
    expect(safety.appVersion).toBe(BACKUP_APP_VERSION);
    expect(safety.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);

    // السياق العملي: مسح ثم استعادة من نُسخة الأمان نفسها.
    await Promise.all(db.tables.map((table) => table.clear()));
    await importBackup(safety);

    const walletsAfter = await db.table('wallets').count();
    expect(walletsAfter).toBeGreaterThan(0);
  });
});

describe('compareBackupVersion — أ1', () => {
  it('يعتبر الإصدار الأحدث رفضاً (newer)', () => {
    expect(compareBackupVersion('2.8.0', '2.7.5')).toBe('newer');
    expect(compareBackupVersion('3.0.0', '2.7.5')).toBe('newer');
  });

  it('يعتبر الإصدار الأقدم تحذيراً (older)', () => {
    expect(compareBackupVersion('2.6.9', '2.7.5')).toBe('older');
    expect(compareBackupVersion('2.7', '2.7.5')).toBe('older');
  });

  it('يعتبر الإصدار المطابق حالاً (same)', () => {
    expect(compareBackupVersion('2.7.5', '2.7.5')).toBe('same');
  });

  it('يتحمّل الأجزاء غير الرقمية بقراءتها صفراً', () => {
    expect(compareBackupVersion('2.7.x', '2.7.5')).toBe('older');
    expect(compareBackupVersion('2.7.5-beta', '2.7.5')).toBe('same');
  });
});
/* ---------- الميزانية الشهرية — 2.11.0 §5 ---------- */

describe('backup budgets — 2.11.0 §5', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('round-trips budgets through export and import', async () => {
    await seed();
    const categoryId = (await db.table('categories').toArray())[0].id;
    const usdId = (await db.table('currencies').toArray()).find(
      (c) => c.isPrimary,
    )!.id;

    await db.table('budgets').add({
      categoryId,
      month: '2026-12',
      currencyId: usdId,
      amount: 5000000,
      createdAt: 1000,
      updatedAt: 1000,
    });

    const backup = await exportBackup();
    expect(backup.data.budgets).toHaveLength(1);
    expect(getBackupCounts(backup).budgets).toBe(1);

    // استيراد في قاعدة فارغة يحفظ الصف كاملاً.
    await Promise.all(db.tables.map((t) => t.clear()));
    await importBackup(backup);
    const budgets = await db.table('budgets').toArray();
    expect(budgets).toHaveLength(1);
    expect(budgets[0].month).toBe('2026-12');
    expect(budgets[0].amount).toBe(5000000);
    expect(budgets[0].categoryId).toBe(categoryId);
  });

  it('accepts a legacy ≤ 2.10.0 file without a budgets key and yields zero budgets', async () => {
    await seed();
    await db.table('budgets').add({
      categoryId: (await db.table('categories').toArray())[0].id,
      month: '2026-12',
      currencyId: (await db.table('currencies').toArray())[0].id,
      amount: 1000000,
      createdAt: 1000,
      updatedAt: 1000,
    });

    const backup = await exportBackup();
    // محاكاة ملف 2.10.0 الأصيلة: بلا مفتاح budgets وببصمة محسوبة على
    // محتوى الملف القديم نفسه — لا تعديل بعد حساب البصمة (فحص السلامة
    // يرفض أي ملف عُدّل بعدها، وهذا باب مكافحة التلاعب لا يُدار حوله).
    const { computeBackupIntegrity } = await import(
      '../../src/services/backupIntegrity'
    );
    const legacy = JSON.parse(backupToJson(backup));
    delete legacy.data.budgets;
    delete legacy.integrity;
    const legacyFile = {
      ...legacy,
      integrity: await computeBackupIntegrity(legacy),
    };

    const parsed = parseBackupJson(JSON.stringify(legacyFile));
    expect(parsed.data.budgets).toEqual([]);

    // الاستيراد يمسح الميزانيات القائمة (استعادة كاملة) بلا أخطاء.
    await importBackup(parsed);
    expect(await db.table('budgets').count()).toBe(0);
    expect(await db.table('financialEvents').count()).toBeGreaterThan(0);
  });

  it('rejects a budgets field that is not an array', () => {
    expect(() =>
      validateBackup({
        appVersion: '2.11.0',
        schemaVersion: 1,
        exportedAt: '2026-12-11T00:00:00.000Z',
        encrypted: false,
        data: {
          currencies: [],
          wallets: [],
          categories: [],
          people: [],
          settings: [],
          financialEvents: [],
          debts: [],
          debtPayments: [],
          financialPlans: [],
          planPayments: [],
          budgets: 'not-an-array',
        },
      }),
    ).toThrow(ValidationError);
  });
});
