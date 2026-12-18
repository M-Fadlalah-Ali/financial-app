import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../src/db/database';
import { ValidationError } from '../../src/db/errors';
import {
  exportBackup,
  importBackup,
  upgradeLegacyBackup,
} from '../../src/services/backupService';
import {
  isTagsEnabled,
  setTagsEnabled,
} from '../../src/services/settingsService';
import {
  createTag,
  deleteTag,
  listActiveTags,
  listEventsByTagState,
  listTags,
  setEventTags,
  setTagArchived,
  updateTag,
} from '../../src/services/tagService';

/* ---------- الوسوم — مواصفة 2.20.0 §8 ---------- */

beforeEach(async () => {
  await db.open();
});

afterEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
});

/** الأساس: عملة ومحفظة وتصنيف — مرة لكل اختبار قبل أي حدث. */
async function seedBase(): Promise<void> {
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
  await db.table('categories').bulkAdd([
    {
      id: 1, name: 'طعام', icon: 'expense', color: '', type: 'EXPENSE',
      isArchived: false, sortOrder: 0, createdAt: now, updatedAt: now,
    },
  ]);
}

/** حركة واحدة فقط — الأساس يجب أن يكون مُبذَّراً قبله. */
async function seedEvent(overrides?: { tagIds?: number[] }): Promise<number> {
  const now = Date.now();
  const id = (await db.table('financialEvents').add({
    type: 'EXPENSE',
    sourceWalletId: 1,
    destinationWalletId: undefined,
    amount: 50_000,
    date: '2026-12-18',
    categoryId: 1,
    notes: 'غداء',
    isArchived: false,
    createdAt: now,
    updatedAt: now,
    tagIds: overrides?.tagIds,
  } as never)) as number;
  return id;
}

describe('tagService — 2.20.0 §8.1', () => {
  beforeEach(async () => {
    await seedBase();
    await seedEvent();
  });

  it('creates a tag with name and palette color and lists it', async () => {
    const id = await createTag({ name: 'رحلة العقار', color: '#1e88e5' });
    const tags = await listTags();
    expect(tags).toHaveLength(1);
    expect(tags[0]).toMatchObject({
      id, name: 'رحلة العقار', color: '#1e88e5', isArchived: false,
    });
  });

  it('rejects an empty or overlong name and off-palette colors', async () => {
    await expect(createTag({ name: '   ' })).rejects.toThrow(ValidationError);
    await expect(
      createTag({ name: 'ا'.repeat(41) }),
    ).rejects.toThrow(ValidationError);
    await expect(
      createTag({ name: 'سليم', color: '#ff00aa' }),
    ).rejects.toThrow(ValidationError);
  });

  it('rejects a duplicate name among active tags but allows archived reuse', async () => {
    await createTag({ name: 'مشاريع' });
    await expect(createTag({ name: '  مشاريع  ' })).rejects.toThrow(
      ValidationError,
    );
    const tag = (await listTags())[0];
    await setTagArchived(tag.id, true);
    // الأرشفة تحرر الاسم — الإنشاة الجديدة تُقبل.
    const second = await createTag({ name: 'مشاريع' });
    expect(Number.isInteger(second)).toBe(true);
    // استرجاع القديمة الآن يتعارض مع الجديدة.
    await expect(setTagArchived(tag.id, false)).rejects.toThrow(
      ValidationError,
    );
  });

  it('update renames and recolors with the same exclusions', async () => {
    const id = await createTag({ name: 'مشاريع' });
    await updateTag(id, { name: 'مشاريع العقار', color: '#f9a825' });
    const tag = (await listTags())[0];
    expect(tag.name).toBe('مشاريع العقار');
    expect(tag.color).toBe('#f9a825');
    await expect(updateTag(id, { name: '   ' })).rejects.toThrow(
      ValidationError,
    );
  });

  it('archiving hides from the active list but keeps events untouched', async () => {
    const id = await createTag({ name: 'مشاريع' });
    const eventId = await seedEvent();
    await setEventTags(eventId, [id]);
    await setTagArchived(id, true);
    expect(await listActiveTags()).toHaveLength(0);
    const event = await db.table('financialEvents').get(eventId);
    expect(event?.tagIds).toEqual([id]);
    await setTagArchived(id, false);
    expect(await listActiveTags()).toHaveLength(1);
  });

  it('deleting a tag strips it from every event atomically', async () => {
    const a = await createTag({ name: 'أ' });
    const b = await createTag({ name: 'ب' });
    const eventId = await seedEvent();
    await setEventTags(eventId, [a, b]);
    await deleteTag(a);
    const event = await db.table('financialEvents').get(eventId);
    expect(event?.tagIds).toEqual([b]);
    expect(await listTags()).toHaveLength(1);
  });

  it('setEventTags enforces existence, active state, uniqueness and the 5 cap', async () => {
    const t1 = await createTag({ name: 'و1' });
    const t2 = await createTag({ name: 'و2' });
    const eventId = await seedEvent();
    await setEventTags(eventId, [t1, t2]);
    const event = await db.table('financialEvents').get(eventId);
    expect(event?.tagIds).toEqual([t1, t2]);

    await expect(setEventTags(eventId, [t1, t1])).rejects.toThrow(
      ValidationError,
    );
    await expect(setEventTags(eventId, [999])).rejects.toThrow(
      ValidationError,
    );
    await setTagArchived(t2, true);
    await expect(setEventTags(eventId, [t2])).rejects.toThrow(
      ValidationError,
    );

    const five = [t1, await createTag({ name: 'و3' }), await createTag({ name: 'و4' }), await createTag({ name: 'و5' }), await createTag({ name: 'و6' })];
    await setEventTags(eventId, five);
    const sixth = await createTag({ name: 'و7' });
    await expect(setEventTags(eventId, [...five, sixth])).rejects.toThrow(
      ValidationError,
    );
  });

  it('listEventsByTagState resolves a tag, tag-less and all states', async () => {
    const t1 = await createTag({ name: 'سفر' });
    const withTag = await seedEvent();
    await setEventTags(withTag, [t1]);
    const noTag = await seedEvent();

    expect((await listEventsByTagState(t1)).map((e) => e.id)).toEqual([
      withTag,
    ]);
    const none = await listEventsByTagState('none');
    expect(none.map((e) => e.id)).toContain(noTag);
    expect(none.map((e) => e.id)).not.toContain(withTag);
    const all = await listEventsByTagState('all');
    expect(all.length).toBeGreaterThanOrEqual(2);
  });
});

describe('tags settings toggle — 2.20.0 §8.3', () => {
  it('defaults to enabled when the setting is absent', async () => {
    expect(await isTagsEnabled()).toBe(true);
  });

  it('persists the toggle and turning it off touches no tag rows', async () => {
    await createTag({ name: 'مشاريع' });
    await setTagsEnabled(false);
    expect(await isTagsEnabled()).toBe(false);
    expect(await listTags()).toHaveLength(1);
    await setTagsEnabled(true);
    expect(await isTagsEnabled()).toBe(true);
  });
});

describe('backup — 2.20.0 §8.4', () => {
  beforeEach(seedBase);

  it('round-trips tags and event tagIds through export and import', async () => {
    const eventId = await seedEvent();
    const t1 = await createTag({ name: 'رحلة العقار', color: '#1e88e5' });
    const t2 = await createTag({ name: 'مشاريع', color: '#f9a825' });
    await setEventTags(eventId, [t1, t2]);

    const backup = await exportBackup();
    await importBackup(backup);

    const tags = await listTags();
    expect(tags).toHaveLength(2);
    const event = await db.table('financialEvents').get(eventId);
    expect(event?.tagIds).toEqual([t1, t2]);
  });

  it('accepts an old backup without tags (normalized to empty)', async () => {
    const backup = await exportBackup();
    const legacy = { ...backup, data: { ...backup.data } };
    delete (legacy.data as Record<string, unknown>).tags;
    const upgraded = upgradeLegacyBackup(legacy);
    expect(upgraded.data.tags).toEqual([]);
    // والاستيراد الكامل ينجح.
    await importBackup(legacy);
    expect(await listTags()).toHaveLength(0);
  });

  it('rejects deleting a non-empty tags list via the integrity check', async () => {
    await createTag({ name: 'رحلة العقار' });
    const backup = await exportBackup();
    const tampered = { ...backup, data: { ...backup.data } };
    delete (tampered.data as Record<string, unknown>).tags;
    await expect(importBackup(tampered)).rejects.toThrow();
  });
});
