import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../src/db/database';
import { StorageFullError, ValidationError } from '../../src/db/errors';
import {
  runInTransaction,
  STORAGE_FULL_MESSAGE,
} from '../../src/db/transaction';
import { createStandardEvent } from '../../src/services/eventService';
import { SERVICE_MESSAGES } from '../../src/app/i18n';
import { addDays, todayISO } from '../../src/app/utils/date';

/* ---------- رسالة امتلاء التخزين — 2.38.0 (البند 4 من مراجعة الجودة) ---------- */

function quotaError(): Error {
  // المتصفحات ترمي DOMException بهذا الاسم؛ نحاكي الشكل نفسه.
  return Object.assign(
    new Error('The current transaction exceeded its quota allowance.'),
    { name: 'QuotaExceededError' },
  );
}

/** رقعة مؤقتة على جدول الحركات ترمي خطأ الحصة — تُنزع في finally دائماً. */
function patchEventsAddToReject(): () => void {
  const table = db.table('financialEvents') as unknown as {
    add: (...args: unknown[]) => Promise<unknown>;
  };
  const original = table.add;
  table.add = () => Promise.reject(quotaError());
  return () => {
    table.add = original;
  };
}

describe('storage full guard — 2.38.0', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('maps a quota failure raised inside the transaction body', async () => {
    await expect(
      runInTransaction(async () => {
        throw quotaError();
      }),
    ).rejects.toThrow(StorageFullError);
  });

  it('maps a quota failure raised by the database write itself', async () => {
    const restore = patchEventsAddToReject();
    try {
      await expect(
        runInTransaction(async () => {
          await db.table('financialEvents').add({
            type: 'INCOME',
          } as never);
        }),
      ).rejects.toThrow(StorageFullError);
    } finally {
      restore();
    }
  });

  it('a real save surfaces the clear message instead of a raw error', async () => {
    // بذر أدنى: عملة ومحفظة واحدة — لا يحتاج الأمر تصنيفاً (غير مفروض افتراضياً).
    const now = Date.now();
    await db.table('currencies').bulkAdd([
      {
        id: 1, name: 'ريال سعودي', code: 'SAR', symbol: 'ر.س',
        fractionName: 'هللة', decimalPlaces: 2, isArchived: false,
        isPrimary: true, primaryMarker: 1, sortOrder: 0,
        createdAt: now, updatedAt: now,
      },
    ]);
    await db.table('wallets').bulkAdd([
      {
        id: 1, name: 'المحفظة الرئيسية', currencyId: 1,
        allowNegative: false, isArchived: false, sortOrder: 0,
        notes: '', createdAt: now, updatedAt: now,
      },
    ]);

    const restore = patchEventsAddToReject();
    try {
      await expect(
        createStandardEvent({
          type: 'INCOME',
          walletId: 1,
          amountStored: 100_000,
          date: addDays(todayISO(), -1),
        }),
      ).rejects.toThrow(STORAGE_FULL_MESSAGE);
    } finally {
      restore();
    }
  });

  it('passes non-quota failures through untouched', async () => {
    await expect(
      runInTransaction(async () => {
        throw new ValidationError('Amount must be positive.');
      }),
    ).rejects.toThrow(ValidationError);
  });

  it('the storage message carries an Arabic translation (i18n contract)', () => {
    // الماسح الحاكم يفحص رسائل src/services وحدها؛ هذه الرسالة تعيش في
    // طبقة القاعدة — فهذا الاختبار هو الحارس على ترجمتها.
    const entry = SERVICE_MESSAGES[STORAGE_FULL_MESSAGE];
    expect(entry).toBeDefined();
    expect(entry?.ar).toContain('ممتلئة');
    expect(entry?.ar).toContain('نسخة احتياطية');
    expect(entry?.en.length).toBeGreaterThan(10);
  });
});
