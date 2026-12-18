import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { SERVICE_MESSAGES } from '../../src/app/i18n';

/* ---------- فحص رسائل الخدمات — مواصفة 2.19.0 §7.2 ---------- */

const SERVICES_DIR = join(process.cwd(), 'src', 'services');

function walkTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      out.push(...walkTsFiles(full));
    } else if (/\.ts$/.test(name)) {
      out.push(full);
    }
  }
  return out;
}

function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|\s)\/\/[^\n]*/g, '$1');
}

const THROW_LITERAL =
  /throw\s+new\s+\w*Error\(\s*'((?:[^'\\]|\\.)*)'/g;

/** مفاتيح منطقية تقارنها الشفرة (قفل/تشفير) — ليست رسائل عرض. */
const SENTINELS = new Set(['crypto-unavailable', 'invalid-pin']);

/** أسماء بيانات البذر (تصنيفات جاهزة) — تُنشأ بلغة المستخدم عبر
 *  STARTER_CATEGORIES في onboardingService؛ ليست رسائل عرض. */
const DATA_SEEDS = new Set([
  'راتب', 'بيع', 'مكافأة', 'استثمار', 'إيرادات أخرى', 'طعام',
  'مواصلات', 'فواتير', 'إيجار', 'صحة', 'تعليم', 'ترفيه', 'ملابس',
  'صيانة', 'تبرعات وصدقات', 'رسوم تحويل/عمولات', 'مصاريف أخرى',
  'هدايا', 'رسوم تحويل/عمولات',
]);

describe('serviceErrorsI18n — 2.19.0 §7.2', () => {
  it('every thrown service message has a translation entry', () => {
    const violations: string[] = [];
    for (const file of walkTsFiles(SERVICES_DIR)) {
      const stripped = stripComments(readFileSync(file, 'utf-8'));
      for (const m of stripped.matchAll(THROW_LITERAL)) {
        const lit = m[1];
        if (SENTINELS.has(lit)) continue;
        if (SERVICE_MESSAGES[lit] !== undefined) continue;
        violations.push(`${file.replace(SERVICES_DIR, '')} → «${lit}»`);
      }
    }
    expect(violations, `رسائل بلا ترجمة:\n${violations.join('\n')}`).toEqual(
      [],
    );
  });

  it('no untranslated Arabic segments outside throw literals and seeds', () => {
    const violations: string[] = [];
    const AR = /[\u0600-\u06FF][\u0600-\u06FF\u0660-\u0669 \t،؛:«»ـ.\-/]*[\u0600-\u06FF]/g;
    for (const file of walkTsFiles(SERVICES_DIR)) {
      let stripped = stripComments(readFileSync(file, 'utf-8'));
      // انزع حرفي الرمي وكل حرفي مفتاح خريطة معروف قبل الفحص.
      stripped = stripped.replace(THROW_LITERAL, ' ');
      for (const key of Object.keys(SERVICE_MESSAGES)) {
        stripped = stripped.split(`'${key}'`).join(' ');
      }
      for (const m of stripped.matchAll(AR)) {
        const seg = m[0].replace(/\s+/g, ' ').trim();
        if (seg.length < 2) continue;
        if (DATA_SEEDS.has(seg)) continue;
        violations.push(`${file.replace(SERVICES_DIR, '')} → «${seg}»`);
      }
    }
    expect(violations, `نصوص بلا مفتاح:\n${violations.join('\n')}`).toEqual([]);
  });
});
