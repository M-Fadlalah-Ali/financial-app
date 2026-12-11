import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ValidationError } from '../../src/db/errors';
import {
  MIN_BACKUP_PASSWORD_LENGTH,
  decryptBackupEnvelope,
  encryptBackupJson,
  envelopeToJson,
  isBackupPasswordValid,
  isEncryptedBackupEnvelope,
} from '../../src/services/backupCrypto';
import { exportBackup } from '../../src/services/backupService';
import { backupToJson } from '../../src/services/backupService';
import { db } from '../../src/db/database';

describe('backupCrypto — تشفير النسخة (ع2، 03 §2)', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  describe('كلمة المرور (03 §2.2)', () => {
    it('accepts 8+ characters', () => {
      expect(isBackupPasswordValid('12345678')).toBe(true);
      expect(isBackupPasswordValid('كلمة مرور طويلة بما تكفي')).toBe(true);
    });

    it('rejects fewer than 8 characters', () => {
      expect(isBackupPasswordValid('1234567')).toBe(false);
      expect(isBackupPasswordValid('')).toBe(false);
    });

    it('MIN constant is 8', () => {
      expect(MIN_BACKUP_PASSWORD_LENGTH).toBe(8);
    });

    it('encrypt rejects a short password before any crypto work', async () => {
      await expect(encryptBackupJson('{}', '123')).rejects.toThrow(
        ValidationError,
      );
    });
  });

  describe('الغلاف (03 §2.2)', () => {
    it('produces an envelope with required metadata', async () => {
      const env = await encryptBackupJson('{"a":1}', 'secret-pass-1');
      expect(env.app).toBe('financial-app');
      expect(env.format).toBe('financial-backup-encrypted');
      expect(env.envelopeVersion).toBe(1);
      expect(env.kdf).toBe('PBKDF2-SHA256');
      expect(env.cipher).toBe('AES-256-GCM');
      expect(env.iterations).toBe(600_000);
      expect(env.salt).not.toBe('');
      expect(env.iv).not.toBe('');
      expect(env.data).not.toBe('');
    });

    it('hides the plaintext inside the envelope', async () => {
      const plain = '{"secret":"my-financial-data"}';
      const env = await encryptBackupJson(plain, 'secret-pass-1');
      const asText = envelopeToJson(env);
      expect(asText).not.toContain('my-financial-data');
    });

    it('different exports of the same plaintext produce different envelopes', async () => {
      const a = await encryptBackupJson('same-text', 'secret-pass-1');
      const b = await encryptBackupJson('same-text', 'secret-pass-1');
      // ملح وIV عشوائيان لكل عملية
      expect(a.salt).not.toBe(b.salt);
      expect(a.data).not.toBe(b.data);
    });

    it('detection recognizes a real envelope and rejects look-alikes', async () => {
      const env = await encryptBackupJson('{}', 'secret-pass-1');
      expect(isEncryptedBackupEnvelope(env)).toBe(true);
      expect(isEncryptedBackupEnvelope(JSON.parse(envelopeToJson(env)))).toBe(
        true,
      );
      expect(isEncryptedBackupEnvelope({ app: 'financial-app' })).toBe(false);
      expect(isEncryptedBackupEnvelope(null)).toBe(false);
      expect(isEncryptedBackupEnvelope('text')).toBe(false);
    });
  });

  describe('الدورة الكاملة: تشفير ← فك (03 §2.1)', () => {
    it('roundtrips a real backup JSON', async () => {
      const backup = await exportBackup();
      const plainJson = backupToJson(backup);
      const env = await encryptBackupJson(plainJson, 'pass-12345');
      const decrypted = await decryptBackupEnvelope(
        env,
        'pass-12345',
      );
      expect(decrypted).toBe(plainJson);
    });

    it('rejects a wrong password with one unified error', async () => {
      const env = await encryptBackupJson('{"a":1}', 'right-pass-1');
      await expect(
        decryptBackupEnvelope(env, 'wrong-pass'),
      ).rejects.toThrow(ValidationError);
    });

    it('rejects a tampered ciphertext (GCM integrity)', async () => {
      const env = await encryptBackupJson('{"a":1}', 'right-pass-1');
      // قلب بايت واحد في النص المسلّح
      const bytes = atob(env.data);
      const flipped =
        bytes.slice(0, 10) +
        String.fromCharCode(bytes.charCodeAt(10) ^ 0x01) +
        bytes.slice(11);
      env.data = btoa(flipped);
      await expect(
        decryptBackupEnvelope(env, 'right-pass-1'),
      ).rejects.toThrow(ValidationError);
    });
  });
});
