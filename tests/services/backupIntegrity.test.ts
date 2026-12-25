import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ValidationError } from '../../src/db/errors';
import { db } from '../../src/db/database';
import {
  exportBackup,
  importBackup,
  parseBackupJson,
  upgradeLegacyBackup,
  type BackupFile,
} from '../../src/services/backupService';
import {
  canonicalJson,
  sha256Hex,
  verifyBackupIntegrity,
} from '../../src/services/backupIntegrity';

describe('backupIntegrity — بصمة التحقق (ع10، 03 §3)', () => {
  describe('canonicalJson', () => {
    it('is stable regardless of key order', () => {
      const a = canonicalJson({ b: 1, a: 2 });
      const b = canonicalJson({ a: 2, b: 1 });
      expect(a).toBe(b);
    });

    it('sorts keys recursively', () => {
      const a = canonicalJson({ x: { d: 1, c: 2 }, m: [{ z: 1, y: 2 }] });
      const b = canonicalJson({ m: [{ y: 2, z: 1 }], x: { c: 2, d: 1 } });
      expect(a).toBe(b);
    });

    it('keeps array order meaningful', () => {
      expect(canonicalJson([1, 2])).not.toBe(canonicalJson([2, 1]));
    });

    it('handles scalars and null', () => {
      expect(canonicalJson(null)).toBe('null');
      expect(canonicalJson(5)).toBe('5');
      expect(canonicalJson('نص عربي')).toBe(JSON.stringify('نص عربي'));
    });
  });

  describe('sha256Hex', () => {
    it('matches the known SHA-256 of "abc"', async () => {
      // المتجه القياسي من FIPS 180-4
      expect(await sha256Hex('abc')).toBe(
        'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
      );
    });
  });

  describe('الحقل integrity مع النسخ الحقيقية', () => {
    beforeEach(async () => {
      await db.open();
    });

    afterEach(async () => {
      await Promise.all(db.tables.map((table) => table.clear()));
    });

    it('exportBackup attaches a valid integrity field', async () => {
      const backup = await exportBackup();
      expect(backup.integrity).toBeDefined();
      expect(backup.integrity?.algorithm).toBe('sha256');
      expect(backup.integrity?.value).toHaveLength(64);
      // لا استثناء عند التحقق
      await expect(verifyBackupIntegrity(backup)).resolves.toBeUndefined();
    });

    it('survives a JSON roundtrip', async () => {
      const backup = await exportBackup();
      const parsed = parseBackupJson(JSON.stringify(backup));
      await expect(verifyBackupIntegrity(parsed)).resolves.toBeUndefined();
    });

    it('rejects a tampered file (one amount changed)', async () => {
      const backup = await exportBackup();
      backup.data.currencies.push({
        id: 999,
        name: 'تلاعب',
        code: 'TAM',
        decimalPlaces: 2,
        isArchived: false,
        isPrimary: false,
        sortOrder: 0,
        createdAt: 1,
        updatedAt: 1,
      });
      await expect(verifyBackupIntegrity(backup)).rejects.toThrow(
        ValidationError,
      );
    });

    it('rejects a malformed integrity field', async () => {
      const backup = await exportBackup();
      backup.integrity = { algorithm: 'md5', value: 'x' } as never;
      await expect(verifyBackupIntegrity(backup)).rejects.toThrow(
        ValidationError,
      );
    });

    it('skips the check for legacy files without the field', async () => {
      const backup = await exportBackup();
      delete backup.integrity;
      await expect(verifyBackupIntegrity(backup)).resolves.toBeUndefined();
    });

    it('2.32.0: accepts a pre-2.17 backup after validateBackup adds the empty keys', async () => {
      const backup = await exportBackup();
      // نسخة ما قبل 2.17: بلا المفتاحين، والبصمة محسوبة على ما بقي.
      const { integrity: omitted, ...rest } = backup;
      void omitted;
      const {
        planTemplates: omitPlans,
        recurringTransactions: omitRules,
        ...legacyData
      } = rest.data;
      void omitPlans;
      void omitRules;
      const legacyRest = { ...rest, data: legacyData };
      // مسار الاستيراد نفسه: validateBackup يضيف المفتاحين فارغين ثم يفحص.
      const upgraded = {
        ...legacyRest,
        data: { ...legacyData, planTemplates: [], recurringTransactions: [] },
        integrity: {
          algorithm: 'sha256' as const,
          value: await sha256Hex(canonicalJson(legacyRest)),
        },
      } as unknown as BackupFile;
      await expect(verifyBackupIntegrity(upgraded)).resolves.toBeUndefined();
    });

    it('2.32.0: تسامح المفاتيح الفارغة لا يقبل ملفاً مُتلاعباً به فعلاً', async () => {
      const backup = await exportBackup();
      const { integrity: omitted, ...rest } = backup;
      void omitted;
      const {
        planTemplates: omitPlans,
        recurringTransactions: omitRules,
        ...legacyData
      } = rest.data;
      void omitPlans;
      void omitRules;
      const legacyRest = { ...rest, data: legacyData };
      const tampered = {
        ...legacyRest,
        data: { ...legacyData, planTemplates: [], recurringTransactions: [] },
        integrity: {
          algorithm: 'sha256' as const,
          value: await sha256Hex(canonicalJson(legacyRest)),
        },
      } as unknown as BackupFile;
      // تلاعب حقيقي بعد التصدير: عملة زائدة — لا تباين يقبله.
      tampered.data.currencies.push({
        id: 997,
        name: 'تلاعب',
        code: 'TAM3',
        decimalPlaces: 2,
        isArchived: false,
        isPrimary: false,
        sortOrder: 0,
        createdAt: 1,
        updatedAt: 1,
      });
      await expect(verifyBackupIntegrity(tampered)).rejects.toThrow(
        ValidationError,
      );
    });

    it('importBackup refuses a tampered file and changes nothing', async () => {
      const original = await exportBackup();
      const tampered = JSON.parse(JSON.stringify(original)) as BackupFile;
      tampered.data.currencies.push({
        id: 998,
        name: 'تلاعب',
        code: 'TAM2',
        decimalPlaces: 2,
        isArchived: false,
        isPrimary: false,
        sortOrder: 0,
        createdAt: 1,
        updatedAt: 1,
      });
      await expect(importBackup(tampered)).rejects.toThrow(ValidationError);
      // القاعدة لم تُمس
      const currencies = await db.table('currencies').toArray();
      expect(currencies.length).toBe(original.data.currencies.length);
    });
  });
});

describe('upgradeLegacyBackup — ترقية النسخ الأقدم (ع12، 03 §4)', () => {
  it('fills missing boolean flags and sortOrder with defaults', () => {
    const backup = {
      appVersion: '2.5.0',
      schemaVersion: 1,
      exportedAt: '2025-01-01T00:00:00.000Z',
      encrypted: false,
      data: {
        currencies: [
          { id: 1, name: 'ل.س', code: 'SYP', decimalPlaces: 2, createdAt: 1, updatedAt: 1 },
        ],
        wallets: [
          { id: 1, name: 'الصندوق', currencyId: 1, createdAt: 1, updatedAt: 1 },
        ],
        categories: [
          { id: 1, name: 'طعام', type: 'EXPENSE', createdAt: 1, updatedAt: 1 },
        ],
        people: [{ id: 1, name: 'أحمد', createdAt: 1, updatedAt: 1 }],
        settings: [],
        financialEvents: [],
        debts: [],
        debtPayments: [],
        financialPlans: [],
        planPayments: [],
      },
    } as unknown as BackupFile;

    const upgraded = upgradeLegacyBackup(backup);
    expect(upgraded.data.currencies[0].isArchived).toBe(false);
    expect(upgraded.data.currencies[0].isPrimary).toBe(false);
    expect(upgraded.data.currencies[0].sortOrder).toBe(0);
    expect(upgraded.data.wallets[0].allowNegative).toBe(false);
    expect(upgraded.data.categories[0].sortOrder).toBe(0);
    expect(upgraded.data.people[0].isArchived).toBe(false);
  });

  it('fills missing currencyId on debts/plans from the primary currency', () => {
    const backup = {
      appVersion: '2.6.0',
      schemaVersion: 1,
      exportedAt: '2025-01-01T00:00:00.000Z',
      encrypted: false,
      data: {
        currencies: [
          { id: 7, name: 'ب', code: 'B', decimalPlaces: 2, isArchived: false, isPrimary: false, sortOrder: 0, createdAt: 1, updatedAt: 1 },
          { id: 3, name: 'أ', code: 'A', decimalPlaces: 2, isArchived: false, isPrimary: true, sortOrder: 0, createdAt: 1, updatedAt: 1 },
        ],
        wallets: [],
        categories: [],
        people: [],
        settings: [],
        financialEvents: [],
        debts: [{ id: 1, personId: 1, type: 'PAYABLE', originalAmount: 100, remainingAmount: 100, status: 'active', createdAt: 1, updatedAt: 1 }],
        debtPayments: [],
        financialPlans: [{ id: 1, name: 'خطة', type: 'saving', totalAmount: 50, status: 'active', scheduleMethod: 'manual', createdAt: 1, updatedAt: 1 }],
        planPayments: [{ id: 1, planId: 1, expectedDate: '2025-02-01', expectedAmount: 10, createdAt: 1, updatedAt: 1 }],
      },
    } as unknown as BackupFile;

    const upgraded = upgradeLegacyBackup(backup);
    expect(upgraded.data.debts[0].currencyId).toBe(3);
    expect(upgraded.data.financialPlans[0].currencyId).toBe(3);
    expect(upgraded.data.planPayments[0].isDeferred).toBe(false);
  });

  it('falls back to the single currency when none is primary', () => {
    const backup = {
      appVersion: '2.6.0',
      schemaVersion: 1,
      exportedAt: '2025-01-01T00:00:00.000Z',
      encrypted: false,
      data: {
        currencies: [
          { id: 9, name: 'وحيدة', code: 'ONE', decimalPlaces: 2, isArchived: false, isPrimary: false, sortOrder: 0, createdAt: 1, updatedAt: 1 },
        ],
        wallets: [],
        categories: [],
        people: [],
        settings: [],
        financialEvents: [],
        debts: [{ id: 1, personId: 1, type: 'PAYABLE', originalAmount: 100, remainingAmount: 100, status: 'active', createdAt: 1, updatedAt: 1 }],
        debtPayments: [],
        financialPlans: [],
        planPayments: [],
      },
    } as unknown as BackupFile;

    const upgraded = upgradeLegacyBackup(backup);
    expect(upgraded.data.debts[0].currencyId).toBe(9);
  });

  it('is a no-op for a complete modern backup', async () => {
    const backup = await exportBackup();
    const upgraded = upgradeLegacyBackup(backup);
    expect(upgraded).toEqual(backup);
  });
});
