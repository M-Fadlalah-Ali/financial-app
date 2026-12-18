import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../src/db/database';
import { ValidationError } from '../../src/db/errors';
import {
  exportBackup,
  importBackup,
} from '../../src/services/backupService';
import {
  createPlanTemplate,
  deletePlanTemplate,
  listPlanTemplates,
} from '../../src/services/templateService';

/* ---------- Fixture ---------- */

beforeEach(async () => {
  await db.open();
});

afterEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
});

const VALID_INPUT = {
  name: 'جمعية رمضان',
  planType: 'association' as const,
  frequency: 'semi_monthly' as const,
  position: 'last' as const,
  count: 10,
};

/* ---------- القوالب الخاصة — مواصفة 2.15.0 §3.2 ---------- */

describe('templateService — 2.15.0 §3.2', () => {
  it('creates a custom template and lists it after built-ins', async () => {
    const id = await createPlanTemplate(VALID_INPUT);
    expect(Number.isInteger(id)).toBe(true);

    const all = await listPlanTemplates();
    // المدمجة خمسة أولاً (بمعرفات نصية)، ثم الخاصة.
    expect(all.length).toBe(6);
    const custom = all[all.length - 1];
    expect(custom.id).toBe(id);
    expect(custom.name).toBe('جمعية رمضان');
    expect(custom.count).toBe(10);
    expect(custom.createdAt).toBeGreaterThan(0);
    expect(custom.updatedAt).toBeGreaterThan(0);
  });

  it('rejects an empty name', async () => {
    await expect(
      createPlanTemplate({ ...VALID_INPUT, name: '   ' }),
    ).rejects.toThrow(ValidationError);
  });

  it('rejects a name duplicated by a custom template', async () => {
    await createPlanTemplate(VALID_INPUT);
    await expect(
      createPlanTemplate({ ...VALID_INPUT, frequency: 'monthly' }),
    ).rejects.toThrow('اسم القالب مستخدم بالفعل.');
  });

  it('rejects a name duplicated by a built-in template', async () => {
    await expect(
      createPlanTemplate({ ...VALID_INPUT, name: 'تقسيط 12 شهراً' }),
    ).rejects.toThrow('اسم القالب مستخدم بالفعل.');
  });

  it('rejects invalid counts and invalid frequency', async () => {
    await expect(
      createPlanTemplate({ ...VALID_INPUT, count: 0 }),
    ).rejects.toThrow(ValidationError);
    await expect(
      createPlanTemplate({ ...VALID_INPUT, count: 601 }),
    ).rejects.toThrow(ValidationError);
    await expect(
      createPlanTemplate({
        ...VALID_INPUT,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        frequency: 'yearly' as any,
      }),
    ).rejects.toThrow(ValidationError);
  });

  it('deletes a custom template but built-ins are structurally undeletable', async () => {
    const id = await createPlanTemplate(VALID_INPUT);
    await deletePlanTemplate(id);
    const all = await listPlanTemplates();
    expect(all.length).toBe(5);
    expect(all.find((t) => t.id === id)).toBeUndefined();

    // المدمجة بمعرف نصي لا يوجد في القاعدة — الحذف يفشل برسالة واضحة.
    await expect(
      deletePlanTemplate('builtin-installment-12m'),
    ).rejects.toThrow('القالب غير موجود.');
    await expect(deletePlanTemplate(999_999)).rejects.toThrow(
      'القالب غير موجود.',
    );
  });

  it('round-trips a custom template through backup export and import', async () => {
    const id = await createPlanTemplate(VALID_INPUT);

    const backup = await exportBackup();
    // استيراد النسخة نفسها بعد مسح الجداول يمثل «استعادة على جهاز جديد».
    await importBackup(backup);

    const all = await listPlanTemplates();
    const restored = all.find((t) => t.id === id);
    expect(restored).toBeDefined();
    expect(restored?.name).toBe('جمعية رمضان');
    expect(restored?.frequency).toBe('semi_monthly');
    expect(restored?.count).toBe(10);
  });

  it('accepts an old backup without planTemplates (normalized to empty)', async () => {
    const backup = await exportBackup();
    // محاكاة ملف قديم (≤ 2.14.0) بلا المفتاح.
    const legacy = { ...backup, data: { ...backup.data } };
    delete (legacy.data as Record<string, unknown>).planTemplates;
    await importBackup(legacy);

    const all = await listPlanTemplates();
    expect(all.filter((t) => typeof t.id === 'number')).toHaveLength(0);
  });
});
