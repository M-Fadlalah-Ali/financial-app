import { describe, expect, it } from 'vitest';

import { ValidationError } from '../../src/db/errors';
import {
  BUILT_IN_PLAN_TEMPLATES,
  formatTemplateSummary,
  getPlanTemplate,
  validateTemplateInput,
} from '../../src/domain/planTemplatesCatalog';

/* ---------- الكتالوج المدمج — مواصفة 2.15.0 §3.1 ---------- */

describe('planTemplatesCatalog — 2.15.0 §3.1', () => {
  it('defines five well-formed built-in templates', () => {
    expect(BUILT_IN_PLAN_TEMPLATES).toHaveLength(5);
    for (const t of BUILT_IN_PLAN_TEMPLATES) {
      expect(t.id).toMatch(/^builtin-/);
      expect(t.name.trim().length).toBeGreaterThan(0);
      expect(['installment', 'association', 'project', 'rent', 'saving']).toContain(
        t.planType,
      );
      expect(['daily', 'weekly', 'semi_monthly', 'monthly', 'quarterly']).toContain(
        t.frequency,
      );
      expect(['first', 'last']).toContain(t.position);
      expect(Number.isInteger(t.count)).toBe(true);
      expect(t.count).toBeGreaterThanOrEqual(1);
      expect(t.count).toBeLessThanOrEqual(600);
      if (t.weekStart !== undefined) {
        expect(t.frequency).toBe('weekly');
        expect(t.weekStart).toBeGreaterThanOrEqual(0);
        expect(t.weekStart).toBeLessThanOrEqual(6);
      }
    }
  });

  it('has unique ids and unique names', () => {
    const ids = BUILT_IN_PLAN_TEMPLATES.map((t) => t.id);
    const names = BUILT_IN_PLAN_TEMPLATES.map((t) => t.name);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(names).size).toBe(names.length);
  });

  it('resolves built-in templates by id', () => {
    const t = getPlanTemplate('builtin-installment-12m');
    expect(t?.name).toBe('تقسيط 12 شهراً');
    expect(t?.count).toBe(12);
    expect(getPlanTemplate('builtin-does-not-exist')).toBeUndefined();
  });

  it('formats an Arabic summary for every template', () => {
    const t = BUILT_IN_PLAN_TEMPLATES[0];
    const summary = formatTemplateSummary(t);
    expect(summary.length).toBeGreaterThan(0);
    expect(summary).toContain(String(t.count));
    expect(summary).toContain('دفعة');
  });

  it('validates template input strictly', () => {
    expect(() =>
      validateTemplateInput({
        name: '  ',
        planType: 'installment',
        frequency: 'monthly',
        position: 'first',
        count: 12,
      }),
    ).toThrow(ValidationError);

    expect(() =>
      validateTemplateInput({
        name: 'قالب',
        planType: 'installment',
        frequency: 'monthly',
        position: 'first',
        count: 0,
      }),
    ).toThrow(ValidationError);

    expect(() =>
      validateTemplateInput({
        name: 'قالب',
        planType: 'installment',
        frequency: 'monthly',
        position: 'first',
        count: 601,
      }),
    ).toThrow(ValidationError);

    expect(() =>
      validateTemplateInput({
        name: 'قالب',
        planType: 'installment',
        frequency: 'monthly',
        position: 'first',
        count: 12,
        weekStart: 9,
      }),
    ).toThrow(ValidationError);

    expect(() =>
      validateTemplateInput({
        name: 'قالب',
        planType: 'installment',
        frequency: 'monthly',
        position: 'first',
        count: 12,
        weekStart: 3,
      }),
    ).toThrow(ValidationError);

    const ok = validateTemplateInput({
      name: 'قالبي',
      planType: 'association',
      frequency: 'weekly',
      position: 'last',
      count: 15,
      weekStart: 6,
    });
    expect(ok.name).toBe('قالبي');
  });
});
