import { db } from '../db/database';
import { runInTransaction } from '../db/transaction';
import { ValidationError } from '../db/errors';
import { TAG_COLORS, type FinancialEvent, type Tag } from '../db/types';

/* ---------- الوسوم — مواصفة 2.20.0 §8.1 ---------- */

/** حد الاسم: 1..40 حرفاً بعد تطبيع المسافات الطرفية. */
const NAME_MAX = 40;

/** الحد الأعلى للوسوم على الحركة الواحدة (قرار حجم — 00 §3). */
export const TAGS_PER_EVENT_MAX = 5;

function normalizeName(name: string): string {
  return name.replace(/\s+/g, ' ').trim();
}

function assertName(name: string): string {
  const n = normalizeName(name);
  if (!n) {
    throw new ValidationError('اسم الوسم مطلوب.');
  }
  if (n.length > NAME_MAX) {
    throw new ValidationError('اسم الوسم مطلوب (حتى 40 حرفاً).');
  }
  return n;
}

function assertColor(color: string | undefined): string {
  if (color === undefined) return TAG_COLORS[0];
  if (!(TAG_COLORS as readonly string[]).includes(color)) {
    throw new ValidationError('لون الوسم يجب أن يكون من اللوحة المعتمدة.');
  }
  return color;
}

export async function listTags(): Promise<Tag[]> {
  const rows = (await db.table('tags').toArray()) as Tag[];
  return rows.sort((a, b) => a.createdAt - b.createdAt);
}

export async function listActiveTags(): Promise<Tag[]> {
  return (await listTags()).filter((t) => !t.isArchived);
}

async function assertNoDuplicateName(name: string, exceptId?: number): Promise<void> {
  const n = normalizeName(name);
  const tags = (await db.table('tags').toArray()) as Tag[];
  const clash = tags.some(
    (t) => !t.isArchived && t.id !== exceptId && t.name === n,
  );
  if (clash) {
    throw new ValidationError('يوجد وسم نشط بهذا الاسم بالفعل.');
  }
}

export async function createTag(input: {
  name: string;
  color?: string;
}): Promise<number> {
  return runInTransaction(async () => {
    const name = assertName(input.name);
    await assertNoDuplicateName(name);
    const color = assertColor(input.color);
    const now = Date.now();
    return (await db.table('tags').add({
      name,
      color,
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    })) as number;
  });
}

export async function updateTag(
  id: number,
  patch: { name?: string; color?: string },
): Promise<void> {
  return runInTransaction(async () => {
    const tag = (await db.table('tags').get(id)) as Tag | undefined;
    if (!tag) {
      throw new ValidationError('الوسم غير موجود.');
    }
    const name = patch.name !== undefined ? assertName(patch.name) : tag.name;
    await assertNoDuplicateName(name, id);
    const color =
      patch.color !== undefined ? assertColor(patch.color) : tag.color;
    await db.table('tags').update(id, { name, color, updatedAt: Date.now() });
  });
}

/**
 * الأرشفة تخفي الوسم من المنتقي وتتركه على حركاته السابقة — التاريخ
 * يبقى صادقاً. الاسترجاع يرفض لو صار اسمه محتجزاً بوسم نشط آخر.
 */
export async function setTagArchived(id: number, archived: boolean): Promise<void> {
  return runInTransaction(async () => {
    const tag = (await db.table('tags').get(id)) as Tag | undefined;
    if (!tag) {
      throw new ValidationError('الوسم غير موجود.');
    }
    if (!archived) {
      await assertNoDuplicateName(tag.name, id);
    }
    await db.table('tags').update(id, {
      isArchived: archived,
      updatedAt: Date.now(),
    });
  });
}

/**
 * الحذف ينزع الوسم من كل الحركات الحاملة له داخل معاملة ذرية ثم يحذف
 * الصف — إما يكتمل الاثنان أو لا شيء (الوسم خفيف فالحذف مسموح بكسر
 * الارتباط، خلافاً للتصنيف المحاسبي).
 */
export async function deleteTag(id: number): Promise<void> {
  return runInTransaction(async () => {
      const tag = (await db.table('tags').get(id)) as Tag | undefined;
      if (!tag) {
        throw new ValidationError('الوسم غير موجود.');
      }
      const events = (await db
        .table('financialEvents')
        .toArray()) as FinancialEvent[];
      const affected = events.filter(
        (e) => e.tagIds !== undefined && e.tagIds.includes(id),
      );
      for (const e of affected) {
        const next = (e.tagIds ?? []).filter((t) => t !== id);
        await db.table('financialEvents').update(e.id, {
          tagIds: next.length > 0 ? next : undefined,
          updatedAt: Date.now(),
        });
      }
      await db.table('tags').delete(id);
    },
  );
}

/**
 * يسند وسوم الحركة بالتحقق الكامل: موجودة ونشطة وبلا تكرار وبسقف 5 —
 * على صف الحركة فقط بلا مساس المبالغ والتواريخ.
 */
export async function setEventTags(
  eventId: number,
  tagIds: number[],
): Promise<void> {
  return runInTransaction(async () => {
      const event = (await db
        .table('financialEvents')
        .get(eventId)) as FinancialEvent | undefined;
      if (!event) {
        throw new ValidationError('الحركة غير موجودة.');
      }
      const unique = [...new Set(tagIds)];
      if (unique.length !== tagIds.length) {
        throw new ValidationError('لا يمكن تكرار الوسم في الحركة نفسها.');
      }
      if (unique.length > TAGS_PER_EVENT_MAX) {
        throw new ValidationError(
          'الحد الأعلى 5 وسوم للحركة الواحدة.',
        );
      }
      for (const id of unique) {
        const tag = (await db.table('tags').get(id)) as Tag | undefined;
        if (!tag) {
          throw new ValidationError('الوسم غير موجود.');
        }
        if (tag.isArchived) {
          throw new ValidationError('الوسم مؤرشف — فعّله أو اختر غيره.');
        }
      }
      await db.table('financialEvents').update(eventId, {
        tagIds: unique.length > 0 ? unique : undefined,
        updatedAt: Date.now(),
      });
    },
  );
}

/** حالات فلتر السجل: وسم محدد / بلا وسم / الكل (§8.1). */
export type TagFilterState = number | 'none' | 'all';

export async function listEventsByTagState(
  state: TagFilterState,
): Promise<FinancialEvent[]> {
  const events = (await db
    .table('financialEvents')
    .toArray()) as FinancialEvent[];
  if (state === 'all') return events;
  if (state === 'none') {
    return events.filter(
      (e) => e.tagIds === undefined || e.tagIds.length === 0,
    );
  }
  return events.filter((e) => e.tagIds !== undefined && e.tagIds.includes(state));
}
