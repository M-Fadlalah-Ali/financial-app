import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../src/db/database';
import { SETTINGS_KEYS } from '../../src/services/settingsService';
import {
  PIN_MAX_LENGTH,
  PIN_MIN_LENGTH,
  disableAppLock,
  isAppLockEnabled,
  isCryptoAvailable,
  isValidPinFormat,
  setupAppLock,
  verifyAppLockPin,
} from '../../src/services/appLockService';

describe('appLockService — قفل التطبيق (02_ui_spec_2.8.0)', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  describe('صيغة الرقم السري (§3.1: 4–8 خانات، أرقام فقط)', () => {
    it('accepts 4 digits', () => {
      expect(isValidPinFormat('1234')).toBe(true);
    });

    it('accepts 8 digits', () => {
      expect(isValidPinFormat('12345678')).toBe(true);
    });

    it('accepts Arabic-Indic digits (٠-٩)', () => {
      // التطبيق عربي أولاً — إدخال لوحة الأرقام العربية مقبول ويُطبَّع.
      expect(isValidPinFormat('١٢٣٤')).toBe(true);
    });

    it('rejects fewer than 4 digits', () => {
      expect(isValidPinFormat('123')).toBe(false);
    });

    it('rejects more than 8 digits', () => {
      expect(isValidPinFormat('123456789')).toBe(false);
    });

    it('rejects empty and non-digit input', () => {
      expect(isValidPinFormat('')).toBe(false);
      expect(isValidPinFormat('12a4')).toBe(false);
      expect(isValidPinFormat('12 4')).toBe(false);
    });
  });

  describe('التعيين والتفعيل (§3.2)', () => {
    it('is disabled by default', async () => {
      expect(await isAppLockEnabled()).toBe(false);
    });

    it('enables after setup with a valid PIN', async () => {
      await setupAppLock('1234');
      expect(await isAppLockEnabled()).toBe(true);
    });

    it('stores only a salted PBKDF2 reference, never the PIN', async () => {
      await setupAppLock('54321');
      const raw = await db.table('settings').get(
        SETTINGS_KEYS.APP_LOCK_HASH,
      );
      expect(raw?.value).toBeDefined();
      // لا أثر للرقم الخام في أي صورة
      expect(String(raw?.value)).not.toContain('54321');
      // الصيغة: base64(salt):base64(hash)
      expect(String(raw?.value)).toMatch(
        /^[A-Za-z0-9+/]+={0,2}:[A-Za-z0-9+/]+={0,2}$/,
      );
    });

    it('rejects an invalid PIN format', async () => {
      await expect(setupAppLock('12')).rejects.toThrow('invalid-pin');
      await expect(setupAppLock('abcdefgh')).rejects.toThrow('invalid-pin');
      expect(await isAppLockEnabled()).toBe(false);
    });
  });

  describe('التحقق (§3.2: زمن-ثابت)', () => {
    it('verifies the correct PIN', async () => {
      await setupAppLock('1357');
      expect(await verifyAppLockPin('1357')).toBe(true);
    });

    it('rejects a wrong PIN', async () => {
      await setupAppLock('1357');
      expect(await verifyAppLockPin('1358')).toBe(false);
    });

    it('rejects a wrong-length PIN of same digits', async () => {
      await setupAppLock('1357');
      expect(await verifyAppLockPin('135')).toBe(false);
      expect(await verifyAppLockPin('13570')).toBe(false);
    });

    it('accepts the same PIN entered in Arabic-Indic digits', async () => {
      await setupAppLock('1234');
      // ١٢٣٤ = 1234 بالأرقام العربية-الهندية
      expect(await verifyAppLockPin('١٢٣٤')).toBe(true);
    });

    it('returns false when lock is disabled', async () => {
      expect(await verifyAppLockPin('1234')).toBe(false);
    });

    it('derives a different hash for each setup (random salt)', async () => {
      await setupAppLock('9999');
      const first = String(
        (await db.table('settings').get(SETTINGS_KEYS.APP_LOCK_HASH))
          ?.value,
      );
      await setupAppLock('9999');
      const second = String(
        (await db.table('settings').get(SETTINGS_KEYS.APP_LOCK_HASH))
          ?.value,
      );
      // الملح عشوائي لكل تعيين → المرجعان مختلفان لنفس الرقم
      expect(first).not.toBe(second);
      // وكلاهما يتحقق صحيحاً لنفس الرقم
      expect(await verifyAppLockPin('9999')).toBe(true);
    });
  });

  describe('الإطفاء (§3.1: يُمحى العلم والمرجع معاً)', () => {
    it('clears both keys on disable', async () => {
      await setupAppLock('2468');
      await disableAppLock();
      expect(await isAppLockEnabled()).toBe(false);
      expect(
        await db.table('settings').get(SETTINGS_KEYS.APP_LOCK_HASH),
      ).toBeUndefined();
      expect(await verifyAppLockPin('2468')).toBe(false);
    });

    it('disable works even when lock was never enabled', async () => {
      await disableAppLock();
      expect(await isAppLockEnabled()).toBe(false);
    });
  });

  describe('حدود الخدمة', () => {
    it('PIN length bounds are 4 and 8', () => {
      expect(PIN_MIN_LENGTH).toBe(4);
      expect(PIN_MAX_LENGTH).toBe(8);
    });

    it('crypto availability is detectable (true in test env)', () => {
      // بيئة vitest (node ≥ 16) توفر subtle دائماً
      expect(isCryptoAvailable()).toBe(true);
    });
  });
});
