import { db } from '../db/database';
import { ValidationError } from '../db/errors';
import { runInTransaction } from '../db/transaction';
import type { PlanTemplate } from '../db/types';
import {
  BUILT_IN_PLAN_TEMPLATES,
  validateTemplateInput,
  type TemplateInput,
} from '../domain/planTemplatesCatalog';

/* ---------- القوالب الخاصة — مواصفة 2.15.0 §3.2 ---------- */

/** عرض موحد للمدمج (بلا createdAt) والخاص — للمنتقي والإدارة. */
export interface PlanTemplateView {
  id: string | number;
  name: string;
  planType: PlanTemplate['planType'];
  frequency: PlanTemplate['frequency'];
  position: PlanTemplate['position'];
  count: number;
  weekStart?: number;
  createdAt?: number;
  updatedAt?: number;
  builtIn: boolean;
}

/**
 * إنشاء قالب خاص. الاسم غير مكرر مع الخاص والمدمج معاً — لا قالبان
 * يحملان اسماً واحداً في المنتقي.
 */
export async function createPlanTemplate(
  input: TemplateInput,
): Promise<number> {
  const validated = validateTemplateInput(input);

  const nameLower = validated.name.toLowerCase();
  const duplicatedBuiltIn = BUILT_IN_PLAN_TEMPLATES.some(
    (t) => t.name.toLowerCase() === nameLower,
  );
  if (duplicatedBuiltIn) {
    throw new ValidationError('اسم القالب مستخدم بالفعل.');
  }

  return runInTransaction(async () => {
    const existing = await db.table('planTemplates').toArray();
    const duplicated = existing.some(
      (t) => t.name.toLowerCase() === nameLower,
    );
    if (duplicated) {
      throw new ValidationError('اسم القالب مستخدم بالفعل.');
    }

    const now = Date.now();
    const id = (await db.table('planTemplates').add({
      name: validated.name,
      planType: validated.planType,
      frequency: validated.frequency,
      position: validated.position,
      count: validated.count,
      weekStart: validated.weekStart,
      createdAt: now,
      updatedAt: now,
    })) as number;
    return id;
  });
}

/**
 * القائمة الموحدة: المدمجة أولاً (بترتيب الكتالوج) ثم الخاصة بالإنشاء
 * تصاعدياً — المدمجة من الكتالوج لا من القاعدة.
 */
export async function listPlanTemplates(): Promise<PlanTemplateView[]> {
  const customs = await db.table('planTemplates').toArray();
  const builtInViews: PlanTemplateView[] = BUILT_IN_PLAN_TEMPLATES.map(
    (t) => ({ ...t, builtIn: true }),
  );
  const customViews: PlanTemplateView[] = customs
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((t) => ({ ...t, builtIn: false }));
  return [...builtInViews, ...customViews];
}

export async function deletePlanTemplate(id: number | string): Promise<void> {
  // المدمجة بمعرفات نصية لا تصل للقاعدة أصلاً — الحذف عليها مستحيل بنيوياً.
  const numericId = typeof id === 'string' ? undefined : id;
  if (numericId === undefined) {
    throw new ValidationError('القالب غير موجود.');
  }

  return runInTransaction(async () => {
    const row = await db.table('planTemplates').get(numericId);
    if (!row) {
      throw new ValidationError('القالب غير موجود.');
    }
    await db.table('planTemplates').delete(numericId);
  });
}
