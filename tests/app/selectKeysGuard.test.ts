import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * حارس القوائم المنسدلة (2.31.0): منذ 2.19.0 صارت خرائط التسميات دوالاً،
 * فأصبح بناء الخيارات بـ Object.keys(دالة) يعيد قائمة فارغة — 15 قائمة
 * بلا خيارات في 7 شاشات، ولا سبيل من قائمة الخطط إلى المجمدة أو المكتملة
 * أو المؤرشفة. بالإصلاح صارت الخيارات قوائم مفاتيح صريحة (*_KEYS) بجوار
 * دوال التسميات (*_LABELS). هذا الحارس يمنع الارتداد:
 *  - لا يبقى Object.keys على دالة تسميات في src/app.
 *  - كل قائمة *_KEYS تطابق مفاتيح دالة التسميات المقابلة بعينها
 *    وترتيبها (فلا تنفصل قائمة عن تسمياتها فتعود فارغة أو ناقصة).
 */

const APP = join(__dirname, '../../src/app');
const read = (rel: string) => readFileSync(join(APP, rel), 'utf8');

interface Pair {
  file: string;
  keys: string;
  labels: string;
}

const PAIRS: Pair[] = [
  { file: 'screens/PlansScreen.tsx', keys: 'STATUS_KEYS', labels: 'STATUS_LABELS' },
  { file: 'screens/DebtsScreen.tsx', keys: 'STATUS_KEYS', labels: 'STATUS_LABELS' },
  { file: 'screens/DebtsScreen.tsx', keys: 'TYPE_KEYS', labels: 'TYPE_LABELS' },
  { file: 'screens/DebtsReportScreen.tsx', keys: 'STATUS_KEYS', labels: 'STATUS_LABELS' },
  { file: 'screens/DebtsReportScreen.tsx', keys: 'TYPE_KEYS', labels: 'TYPE_LABELS' },
  { file: 'screens/EventLogScreen.tsx', keys: 'TYPE_KEYS', labels: 'TYPE_LABELS' },
  { file: 'components/PlanDialog.tsx', keys: 'TYPE_KEYS', labels: 'TYPE_LABELS' },
  { file: 'components/PlanDialog.tsx', keys: 'FREQUENCY_KEYS', labels: 'FREQUENCY_LABELS' },
  { file: 'components/PlanDialog.tsx', keys: 'POSITION_KEYS', labels: 'POSITION_LABELS' },
  { file: 'components/PlanTemplatesDialog.tsx', keys: 'TYPE_KEYS', labels: 'TYPE_LABELS' },
  { file: 'components/PlanTemplatesDialog.tsx', keys: 'FREQUENCY_KEYS', labels: 'FREQUENCY_LABELS' },
  { file: 'components/PlanTemplatesDialog.tsx', keys: 'POSITION_KEYS', labels: 'POSITION_LABELS' },
  { file: 'components/RecurringDialog.tsx', keys: 'FREQUENCY_KEYS', labels: 'FREQUENCY_LABELS' },
  { file: 'components/RecurringDialog.tsx', keys: 'POSITION_KEYS', labels: 'POSITION_LABELS' },
];

/** مفاتيح قائمة صريحة: محتوى المصفوفة بعد التصريح. */
function arrayKeys(src: string, name: string): string[] {
  const m = src.match(new RegExp(`(?:const|export const) ${name}[^=]*= \\[([^\\]]*)\\]`));
  if (!m) throw new Error(`array ${name} not found`);
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
}

/** مفاتيح دالة تسميات: أسماء خصائص الكائن الحرفي داخلها. */
function fnKeys(src: string, name: string): string[] {
  const start = src.indexOf(` ${name} = (`) >= 0 ? src.indexOf(` ${name} = (`) : src.indexOf(`const ${name} = (`);
  if (start < 0) throw new Error(`function ${name} not found`);
  const body = src.slice(start, src.indexOf('})[key];', start) + 1);
  return [...body.matchAll(/^\s{2}([A-Za-z_]+):/gm)].map((x) => x[1]);
}

describe('حارس القوائم المنسدلة — 2.31.0', () => {
  it('كل قائمة مفاتيح تطابق دالة تسمياتها بعينها وترتيبها', () => {
    for (const { file, keys, labels } of PAIRS) {
      const src = read(file);
      expect(arrayKeys(src, keys), `${file} ${keys}`).toEqual(fnKeys(src, labels));
    }
  });

  it('لا يبقى بناء خيارات بـ Object.keys على دالة تسميات في src/app', () => {
    const files = [
      'screens/PlansScreen.tsx', 'screens/DebtsScreen.tsx', 'screens/DebtsReportScreen.tsx',
      'screens/EventLogScreen.tsx', 'components/PlanDialog.tsx',
      'components/PlanTemplatesDialog.tsx', 'components/RecurringDialog.tsx',
    ];
    for (const f of files) {
      expect(read(f), f).not.toMatch(/Object\.keys\((?:STATUS|TYPE|FREQUENCY|POSITION)_LABELS/);
    }
  });

  it('عدد الأزواج يطابق مواضع الإصلاح الأربعة عشر المعتمدة (15 مطلعاً منها: مرشح نوع السجل لا يعرض «الكل» من الخيار الثابت)', () => {
    expect(PAIRS).toHaveLength(14);
  });
});
