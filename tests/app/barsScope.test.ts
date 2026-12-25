import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * حارس نطاق الموجة 2 (القضبان والنقل) — ماسح مصدر يقيني.
 *
 * يقود الموجة قاعدتان من المالك لا تُثبتان برسم مكوّن وحده:
 *   ٦. الشريطان لا يظهران إلا على الشاشة الرئيسية.
 *   ٢. لا زر عائم — زر الإضافة دائرة بارزة في وسط الشريط المسطح
 *      (بلا قوس — أمر المالك 2.29.0، الخيار ب).
 * ويحرس أيضاً ضد تراكم بقايا الموجة: العناصر التي خرجت من سطح
 * الرئيسية (صف الجرس، مدخل البحث، بطاقتا الميزانية والخطط، الزر العائم)
 * وأسلوبتها ومفاتيح قاموسها ومحددات أدوات اللقطات القديمة.
 */

const ROOT = process.cwd();
const SRC = join(ROOT, 'src');
const APP = join(SRC, 'app');

function walk(dir: string, exts: RegExp): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full, exts));
    else if (exts.test(name)) out.push(full);
  }
  return out;
}

const TS_FILES = walk(SRC, /\.(ts|tsx)$/);
const CSS_FILES = walk(APP, /\.css$/);
const read = (path: string) => readFileSync(path, 'utf-8');
const rel = (path: string) => path.replace(ROOT, '');

/** الملفات التي يذكر فيها الرمز حرفياً (شيفرتها لا تعليقاتها). */
function filesMentioning(files: string[], needle: string): string[] {
  return files.filter((file) => read(file).includes(needle)).map(rel);
}

describe('حارس نطاق الموجة 2 — الشريطان في الرئيسية وحدها', () => {
  it('الشريطين العلوي والسفلي لا يعرضهما إلا الشاشة الرئيسية', () => {
    expect(filesMentioning(TS_FILES, '<TopBar')).toEqual([
      '/src/app/screens/MainScreen.tsx',
    ]);
    expect(filesMentioning(TS_FILES, '<BottomBar')).toEqual([
      '/src/app/screens/MainScreen.tsx',
    ]);
  });

  it('مكوّن الشريطين مستورد في الشاشة الرئيسية فقط (App يستورد النوع وحده)', () => {
    const importers = filesMentioning(
      TS_FILES,
      "from '../components/TopBar'",
    );
    expect(importers).toEqual(['/src/app/screens/MainScreen.tsx']);
    // قيمة BottomBar (لا نوعها) يستوردها ملف واحد: App يستورد النوع وحده.
    const valueImporters = TS_FILES.filter((file) =>
      /import \{ BottomBar[,} ]/.test(read(file)),
    ).map(rel);
    expect(valueImporters).toEqual(['/src/app/screens/MainScreen.tsx']);
  });

  it('لا زر عائم في أي شاشة: صنف الزر العائم اختفى من الشيفرة والأنماط', () => {
    for (const file of [...TS_FILES, ...CSS_FILES]) {
      expect(read(file), rel(file)).not.toContain('main-fab');
    }
  });

  it('زر الإضافة في الشريط السفلي وحده', () => {
    expect(filesMentioning(TS_FILES, 'className="bar-add"')).toEqual([
      '/src/app/components/BottomBar.tsx',
    ]);
  });

  it('لا أثر للقوس القديم في الشيفرة ولا الأنماط (الخيار ب)', () => {
    for (const file of [...TS_FILES, ...CSS_FILES]) {
      expect(read(file), rel(file)).not.toContain('bar-dome');
    }
    const css = read(join(APP, 'styles', 'bottom-bar.css'));
    const add = css.match(/\.bar-add\s*\{[^}]*\}/)?.[0] ?? '';
    expect(add).toContain('border-radius: 50%');
    expect(add).toContain('width: 56px');
    expect(add).toContain('height: 56px');
  });

  it('2.30.0: موضع زر الإضافة يُقاس من الحافة السفلية للشريط بمتغير المسافة', () => {
    const css = read(join(APP, 'styles', 'bottom-bar.css'));
    const bar = css.match(/\.bottom-bar\s*\{[^}]*\}/)?.[0] ?? '';
    const add = css.match(/\.bar-add\s*\{[^}]*\}/)?.[0] ?? '';
    expect(bar).toMatch(/--bar-add-gap:\s*8px/);
    expect(add).toContain('bottom: calc(var(--bar-add-gap) + var(--bar-safe))');
    // الهندسة القديمة (المركز على حدّ القاعدة) اختفت
    expect(add).not.toContain('--bar-flat) - 28px');
    // تعويض المحتوى يتبع أعلى نقطة جديدة: 8px + 56px + 32px متنفساً
    const main = read(join(APP, 'styles', 'main.css'));
    expect(main).toMatch(/padding-bottom: calc\(\s*96px \+/);
  });
});

describe('حارس نطاق الموجة 2 — ما خرج من سطح الرئيسية', () => {
  const DEAD_MARKERS = [
    'notif-bell-row',
    'notif-bell-label',
    'notif-badge',
    'search-opener',
    'bar-spacer',
    'budget-card-',
    'home-plan-',
  ];

  it('عناصر الجرس ومدخل البحث وبطاقتَي الميزانية والخطط حُذفت من الشيفرة والأنماط', () => {
    for (const marker of DEAD_MARKERS) {
      for (const file of [...TS_FILES, ...CSS_FILES]) {
        expect(read(file), `${marker} في ${rel(file)}`).not.toContain(
          marker,
        );
      }
    }
  });

  it('الشاشة الرئيسية لا تستعلم عن الميزانية ولا الخطط بعد اليوم', () => {
    const main = read(join(APP, 'screens', 'MainScreen.tsx'));
    // الجولة 5 (2.35.0) بأمر المالك: سطر مصروف الشهر في الرئيسية مسموح
    // (استعلام المصروفات getMonthExpenseTotals) — المنع الباقي على
    // استعلامات الميزانية والخطط فقط.
    for (const marker of [
      'getMonthSummary',
      'onOpenBudget',
      'financialPlans',
      'planPayments',
    ]) {
      expect(main, marker).not.toContain(marker);
    }
  });

  it('مفاتيح القاموس الميتة حُذفت ومفاتيح الشريطين موجودة', () => {
    const dict = read(join(APP, 'i18n.ts'));
    for (const dead of [
      "'bottombar.settings'",
      "'search.opener'",
      "'budget.card.hint'",
      "'main.morePlans'",
      "'plan.openTabDot'",
      "'plan.noneActiveHint'",
    ]) {
      expect(dict, dead).not.toContain(dead);
    }
    for (const alive of [
      "'topbar.appName'",
      "'topbar.notificationsCount'",
      "'bottombar.budget'",
    ]) {
      expect(dict, alive).toContain(alive);
    }
  });
});

describe('حارس نطاق الموجة 2 — الربط', () => {
  it('App يفتح الميزانية من تبويبها والإعدادات من الشريط العلوي', () => {
    const app = read(join(SRC, 'App.tsx'));
    expect(app).toContain("case 'budget':");
    expect(app).toContain("setScreen({ kind: 'budget' })");
    expect(app).toContain('onOpenSettings=');
    expect(app).not.toContain('onOpenBudget=');
    // خريطة الرجوع بلا مساس: شاشة الميزانية موجودة أصلاً ورجوعها
    // إلى الرئيسية كما كان — لا حالة شاشة جديدة ولا تنقل.
    expect(app).toContain('<BudgetScreen onBack={goHome} />');
    expect(app.match(/\| \{ kind: '[a-zA-Z]+'/g)!.length).toBe(14);
  });

  it('الاتجاه مصدره وحده سمة dir على الجذر: لا اتجاه مثبَّت على body', () => {
    // ورثَته body لـ rtl كانت تغلب سمة dir، فكان اختيار الإنجليزية يُعلن
    // ltr على <html> ويرسم الصفحة كلها rtl — فلا ينعكس الشريطان.
    const global = read(join(APP, 'styles', 'global.css'));
    const bodyRule = global.match(/^body\s*\{[^}]*\}/m)![0];
    expect(
      bodyRule.replace(/\/\*[\s\S]*?\*\//g, ''),
      'body تحدد direction',
    ).not.toContain('direction:');
    // الافتراضي قبل قراءة لغة العرض من قاعدة البيانات: العربية rtl.
    expect(read(join(ROOT, 'index.html'))).toMatch(
      /<html\s+lang="ar"\s+dir="rtl">/,
    );
  });

  it('أداة اللقطات تتبع الشريطين: لا محددات من الواجهة القديمة', () => {
    const script = read(join(ROOT, 'scripts', 'take-screenshots.mjs'));
    for (const stale of [
      '.main-fab',
      '.notif-bell-row',
      '.search-opener',
      '.bar-item',
    ]) {
      expect(script, stale).not.toContain(stale);
    }
    for (const current of [
      '.bar-add',
      '[data-tab="plans"]',
      '[data-tab="budget"]',
      '.top-bar-bell',
      '.top-bar-search',
      '.top-bar-settings',
    ]) {
      expect(script, current).toContain(current);
    }
  });
});
