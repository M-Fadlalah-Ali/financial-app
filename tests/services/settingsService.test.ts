import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../src/db/database';
import { ValidationError } from '../../src/db/errors';
import {
  SETTINGS_KEYS,
  getCategoryRequired,
  getDefaultEventTypeSetting,
  getDefaultTransferFeeCategoryId,
  getFirstDayOfWeek,
  getLanguage,
  getLastEventType,
  getPrimaryCurrencyId,
  getThemeMode,
  recordLastEventType,
  resolveInitialEventType,
  setCategoryRequired,
  setDefaultEventType,
  setDefaultTransferFeeCategoryId,
  setFirstDayOfWeek,
  setLanguage,
  setPrimaryCurrencyId,
  setThemeMode,
} from '../../src/services/settingsService';

describe('settingsService', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  describe('default_event_type — 03 §3.4.1, 02 §4.6.6', () => {
    it('returns EXPENSE when nothing is set', async () => {
      expect(await getDefaultEventTypeSetting()).toBe('EXPENSE');
    });

    it('stores and reads a valid value', async () => {
      await setDefaultEventType('LAST_USED');
      expect(await getDefaultEventTypeSetting()).toBe('LAST_USED');
    });

    it('falls back to EXPENSE for an unknown stored value', async () => {
      await db.table('settings').put({
        key: SETTINGS_KEYS.DEFAULT_EVENT_TYPE,
        value: 'GARBAGE',
        updatedAt: Date.now(),
      });
      expect(await getDefaultEventTypeSetting()).toBe('EXPENSE');
    });
  });

  describe('last_event_type — 03 §3.4.1, 02 §4.6.6', () => {
    it('returns EXPENSE when nothing is set', async () => {
      expect(await getLastEventType()).toBe('EXPENSE');
    });

    it('records RETURN for RETURN_EXPENSE', async () => {
      await recordLastEventType('RETURN_EXPENSE');
      expect(await getLastEventType()).toBe('RETURN');
    });

    it('records RETURN for RETURN_INCOME', async () => {
      await recordLastEventType('RETURN_INCOME');
      expect(await getLastEventType()).toBe('RETURN');
    });

    it('records TRANSFER for TRANSFER', async () => {
      await recordLastEventType('TRANSFER');
      expect(await getLastEventType()).toBe('TRANSFER');
    });

    it('ignores non-dialog types like INITIAL_BALANCE', async () => {
      await recordLastEventType('INITIAL_BALANCE');
      expect(await getLastEventType()).toBe('EXPENSE');
    });
  });

  describe('resolveInitialEventType — 02 §4.6.6', () => {
    it('returns the stored default when it is a specific type', async () => {
      await setDefaultEventType('TRANSFER');
      expect(await resolveInitialEventType()).toBe('TRANSFER');
    });

    it('returns last event type when default is LAST_USED', async () => {
      await setDefaultEventType('LAST_USED');
      await recordLastEventType('INCOME');
      expect(await resolveInitialEventType()).toBe('INCOME');
    });

    it('falls back to EXPENSE when LAST_USED and no previous event', async () => {
      await setDefaultEventType('LAST_USED');
      expect(await resolveInitialEventType()).toBe('EXPENSE');
    });
  });

  describe('category_required — 03 §3.4.1, 02 §4.6.6', () => {
    it('returns false by default', async () => {
      expect(await getCategoryRequired()).toBe(false);
    });

    it('stores true', async () => {
      await setCategoryRequired(true);
      expect(await getCategoryRequired()).toBe(true);
    });

    it('stores false', async () => {
      await setCategoryRequired(true);
      await setCategoryRequired(false);
      expect(await getCategoryRequired()).toBe(false);
    });
  });

  describe('default_transfer_fee_category_id — 03 §3.4.1', () => {
    it('returns undefined by default', async () => {
      expect(await getDefaultTransferFeeCategoryId()).toBeUndefined();
    });

    it('stores and reads an id', async () => {
      await setDefaultTransferFeeCategoryId(42);
      expect(await getDefaultTransferFeeCategoryId()).toBe(42);
    });

    it('clears the id when passed undefined', async () => {
      await setDefaultTransferFeeCategoryId(42);
      await setDefaultTransferFeeCategoryId(undefined);
      expect(await getDefaultTransferFeeCategoryId()).toBeUndefined();
    });
  });

  describe('primary_currency_id — 03 §3.4.1', () => {
    it('returns undefined by default', async () => {
      expect(await getPrimaryCurrencyId()).toBeUndefined();
    });

    it('stores and reads an id', async () => {
      await setPrimaryCurrencyId(7);
      expect(await getPrimaryCurrencyId()).toBe(7);
    });
  });

  describe('first_day_of_week — 03 §3.4.1', () => {
    it('returns undefined by default', async () => {
      expect(await getFirstDayOfWeek()).toBeUndefined();
    });

    it('stores and reads a valid day', async () => {
      await setFirstDayOfWeek(6);
      expect(await getFirstDayOfWeek()).toBe(6);
    });

    it('rejects a value below 0', async () => {
      await expect(setFirstDayOfWeek(-1)).rejects.toThrow(
        ValidationError,
      );
    });

    it('rejects a value above 6', async () => {
      await expect(setFirstDayOfWeek(7)).rejects.toThrow(
        ValidationError,
      );
    });

    it('returns undefined for out-of-range stored value', async () => {
      await db.table('settings').put({
        key: SETTINGS_KEYS.FIRST_DAY_OF_WEEK,
        value: '99',
        updatedAt: Date.now(),
      });
      expect(await getFirstDayOfWeek()).toBeUndefined();
    });
  });

  describe('theme_mode — 03 §3.4.1', () => {
    it('returns light by default', async () => {
      expect(await getThemeMode()).toBe('light');
    });

    it('stores dark', async () => {
      await setThemeMode('dark');
      expect(await getThemeMode()).toBe('dark');
    });

    it('stores system', async () => {
      await setThemeMode('system');
      expect(await getThemeMode()).toBe('system');
    });

    it('falls back to light for an unknown stored value', async () => {
      await db.table('settings').put({
        key: SETTINGS_KEYS.THEME_MODE,
        value: 'neon',
        updatedAt: Date.now(),
      });
      expect(await getThemeMode()).toBe('light');
    });
  });

  describe('app_language — التوطين (المرحلة 4)', () => {
    it('returns ar when nothing is set', async () => {
      expect(await getLanguage()).toBe('ar');
    });

    it('stores and reads en', async () => {
      await setLanguage('en');
      expect(await getLanguage()).toBe('en');
    });

    it('stores and reads ar', async () => {
      await setLanguage('en');
      await setLanguage('ar');
      expect(await getLanguage()).toBe('ar');
    });

    it('falls back to ar for an unknown stored value', async () => {
      await db.table('settings').put({
        key: SETTINGS_KEYS.LANGUAGE,
        value: 'fr',
        updatedAt: Date.now(),
      });
      expect(await getLanguage()).toBe('ar');
    });
  });
});