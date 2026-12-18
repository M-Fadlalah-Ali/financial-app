import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { STRINGS } from '../../src/app/i18n';

/* ---------- فحص نصوص الواجهة — مواصفة 2.19.0 §7.1 ---------- */

const APP_DIR = join(process.cwd(), 'src', 'app');
/** القاموس هو الاستثناء الوحيد — وهو مصدر النصين. */
const EXEMPT_FILES = new Set([join(APP_DIR, 'i18n.ts')]);

/** استثناءات موثقة: فئات محارف تعبير نمطي لسياسة الأرقام — ليست نصوص مستخدم. */
const ALLOWED_SEGMENTS = new Set<string>(['٠-٩', '۰-۹']);

function walkTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      out.push(...walkTsFiles(full));
    } else if (/\.(ts|tsx)$/.test(name)) {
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

const ARABIC_SEGMENT =
  /[\u0600-\u06FF][\u0600-\u06FF\u0660-\u0669 \t،؛:«»ـ.\-/]*[\u0600-\u06FF]/g;

function arabicSegments(src: string): string[] {
  const raw = src.match(ARABIC_SEGMENT) ?? [];
  return raw
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => s.length > 1);
}

const AR_VALUES = new Set(
  Object.values(STRINGS).map((entry) => entry.ar),
);

describe('uiStringsI18n — 2.19.0 §7.1', () => {
  it('every Arabic UI string in src/app is a dictionary ar value', () => {
    const violations: string[] = [];
    for (const file of walkTsFiles(APP_DIR)) {
      if (EXEMPT_FILES.has(file)) continue;
      const stripped = stripComments(readFileSync(file, 'utf-8'));
      for (const seg of arabicSegments(stripped)) {
        if (AR_VALUES.has(seg)) continue;
        if (ALLOWED_SEGMENTS.has(seg)) continue;
        violations.push(`${file.replace(APP_DIR, '')} → «${seg}»`);
      }
    }
    expect(violations, `نصوص بلا مفتاح:\n${violations.join('\n')}`).toEqual(
      [],
    );
  });
});
