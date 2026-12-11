import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../src/db/database';
import {
  BACKUP_REMINDER_DAYS,
  clearBackupReminderForTests,
  getBackupReminderState,
  recordBackupNow,
} from '../../src/services/backupReminderService';

const DAY_MS = 24 * 60 * 60 * 1000;

async function seedEvent(): Promise<void> {
  await db.table('financialEvents').add({
    id: 1,
    type: 'EXPENSE',
    sourceWalletId: 1,
    amount: 1000,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });
}

describe('backupReminderService — التذكير الدوري (ع11، 03 §5)', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('constant is 30 days', () => {
    expect(BACKUP_REMINDER_DAYS).toBe(30);
  });

  it('empty app (no events) never reminds', async () => {
    const state = await getBackupReminderState();
    expect(state.remind).toBe(false);
    expect(state.daysSince).toBe(null);
  });

  it('reminds when there is data but no backup ever', async () => {
    await seedEvent();
    const state = await getBackupReminderState();
    expect(state.remind).toBe(true);
    expect(state.daysSince).toBe(null);
  });

  it('stays quiet for a recent backup', async () => {
    await seedEvent();
    await recordBackupNow(Date.now() - 5 * DAY_MS);
    const state = await getBackupReminderState();
    expect(state.remind).toBe(false);
    expect(state.daysSince).toBe(5);
  });

  it('reminds after 30 days', async () => {
    await seedEvent();
    await recordBackupNow(Date.now() - (BACKUP_REMINDER_DAYS + 1) * DAY_MS);
    const state = await getBackupReminderState();
    expect(state.remind).toBe(true);
    expect(state.daysSince).toBe(BACKUP_REMINDER_DAYS + 1);
  });

  it('does not remind exactly under the threshold (29 days)', async () => {
    await seedEvent();
    await recordBackupNow(Date.now() - (BACKUP_REMINDER_DAYS - 1) * DAY_MS);
    const state = await getBackupReminderState();
    expect(state.remind).toBe(false);
    expect(state.daysSince).toBe(BACKUP_REMINDER_DAYS - 1);
  });

  it('recording a backup silences the reminder immediately', async () => {
    await seedEvent();
    await recordBackupNow(Date.now() - 60 * DAY_MS);
    expect((await getBackupReminderState()).remind).toBe(true);
    await recordBackupNow();
    expect((await getBackupReminderState()).remind).toBe(false);
  });

  it('corrupt last_backup_at is treated as never backed up', async () => {
    await seedEvent();
    await db.table('settings').put({
      key: 'last_backup_at',
      value: 'garbage',
      updatedAt: 1,
    });
    const state = await getBackupReminderState();
    expect(state.remind).toBe(true);
    expect(state.daysSince).toBe(null);
    await clearBackupReminderForTests();
    expect(
      (await db.table('settings').get('last_backup_at')),
    ).toBeUndefined();
  });
});
