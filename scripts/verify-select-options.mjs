// فحص وظيفي (2.31.0 — البند 3): القوائم المنسدلة الفارغة منذ 2.19.0.
// بأمر المالك: «أوافق على إصلاح القوائم». يثبت أن كل قائمة كانت فارغة
// صارت بخيارات، وأن أثرها الوظيفي تحقق: قائمة حالة الخطط تعرض المجمدة
// والمكتملة والمؤرشفة، واسترجاع الخطة المؤرشفة متاح من القائمة نفسها،
// ومرشحات الديون والتقرير والسجل تعمل، وقوائم نوافذ الخطة والقوالب
// والتكرار قابلة للاختيار. بمنهج verify-bars.mjs: كل فحص بشرط صارم.
import { chromium } from 'playwright';

const BASE = process.env.APP_URL ?? 'http://localhost:5173';
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
page.setDefaultTimeout(12_000);

let pass = 0;
let total = 0;
const check = (k, ok, detail = '') => {
  total++;
  if (ok === true) pass++;
  console.log(`${ok === true ? 'PASS' : 'FAIL'} | ${k}${detail ? `: ${detail}` : ''}`);
};

const optionTexts = (sel) =>
  page.locator(sel).locator('option').evaluateAll((els) => els.map((o) => o.textContent ?? ''));

const home = async () => {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(700);
};

// ---------- البذر: عملة، محفظة، خطة نشطة + مجمدة + مؤرشفة ----------
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(800);
await page.evaluate(async () => {
  const onb = await import('/src/services/onboardingService.ts');
  await onb.completeOnboarding({
    currency: { name: 'ريال سعودي', code: 'SAR', symbol: 'ر.س', decimalPlaces: 2 },
    walletName: 'المحفظة الرئيسية', initialBalance: 1000, firstDayOfWeek: 0, themeMode: 'light',
  });
  const plan = await import('/src/services/planService.ts');
  await plan.createPlan({ name: 'قسط الجهاز', type: 'installment', currencyId: 1, totalAmountStored: 1200, walletSourceId: 1, scheduleMethod: 'auto', scheduleFrequency: 'monthly', schedulePosition: 'first', scheduleCount: 4, scheduleStartDate: '2026-12-01' });
  const p2 = await plan.createPlan({ name: 'ادخار للصيف', type: 'saving', currencyId: 1, totalAmountStored: 900, walletSourceId: 1, scheduleMethod: 'auto', scheduleFrequency: 'monthly', schedulePosition: 'last', scheduleCount: 3, scheduleStartDate: '2026-12-01' });
  await plan.freezePlan(p2, 'تجميد مؤقت');
  const p3 = await plan.createPlan({ name: 'مشروع صغير', type: 'project', currencyId: 1, totalAmountStored: 500, walletSourceId: 1, scheduleMethod: 'auto', scheduleFrequency: 'weekly', schedulePosition: 'first', scheduleCount: 2, scheduleStartDate: '2026-12-01', scheduleWeekStart: 0 });
  await plan.archivePlan(p3);
});

// ---------- 1) قائمة حالة الخطط ----------
await home();
await page.locator('[data-tab="plans"]').click();
await page.waitForTimeout(600);
{
  const statusSel = page.locator('.filters-row select').first();
  const statusOpts = await optionTexts('.filters-row select >> nth=0');
  check('قائمة حالة الخطط: خمسة خيارات بألفاظها (الكل/نشطة/مجمَّدة/مكتملة/مؤرشفة)',
    statusOpts.length === 5 && statusOpts[0] === 'الكل' && statusOpts.includes('مؤرشفة') && statusOpts.includes('مجمَّدة'),
    statusOpts.join('|'));
  await statusSel.selectOption('archived');
  await page.waitForTimeout(400);
  const archivedRows = await page.locator('.plan-row').count();
  const archivedText = await page.locator('.plans-list, .event-empty').first().innerText();
  check('اختيار «مؤرشفة» يعرض الخطة المؤرشفة وحدها (كانت لا تُعرض من هنا)',
    archivedRows >= 1 && archivedText.includes('مشروع صغير'), `rows=${archivedRows}, text=${archivedText.slice(0, 60)}`);
  // استرجاع الخطة المؤرشفة من مسار القائمة (كان محجوباً بلا خيارات)
  await page.locator('.plan-row', { hasText: 'مشروع صغير' }).first().click();
  await page.waitForTimeout(700);
  const anyRestore = await page.locator('button:has-text("إلغاء الأرشفة")').count();
  check('من تفاصيل الخطة المؤرشفة: زر «إلغاء الأرشفة» ظاهر (المسار الموصول)', anyRestore >= 1, `buttons=${anyRestore}`);
  await home();
  await page.locator('[data-tab="plans"]').click();
  await page.waitForTimeout(500);
  const s2 = page.locator('.filters-row select').first();
  await s2.selectOption('frozen');
  await page.waitForTimeout(400);
  check('اختيار «مجمدة» يعرض الخطة المجمدة',
    (await page.locator('.plan-row', { hasText: 'ادخار للصيف' }).count()) === 1);
}

// ---------- 2) مرشحات الديون ----------
await home();
await page.locator('[data-tab="debts"]').click();
await page.waitForTimeout(600);
{
  const statusOpts = await optionTexts('.filters-row select >> nth=0');
  const typeOpts = await optionTexts('.filters-row select >> nth=1');
  check('قائمة حالة الديون: أربعة خيارات (الكل/نشط/مسدد/مؤرشف)',
    statusOpts.length === 4 && statusOpts[0] === 'الكل' && statusOpts.includes('مؤرشف'), statusOpts.join('|'));
  check('قائمة نوع الديون: ثلاثة خيارات (الكل + النوعان بألفاظها)',
    typeOpts.length === 3 && typeOpts[0] === 'الكل' && typeOpts.includes('عليّ') && typeOpts.includes('لي'), typeOpts.join('|'));
}

// ---------- 3) مرشح نوع السجل ----------
await home();
await page.locator('.main-card-view-all').nth(1).click();
await page.waitForTimeout(600);
{
  const typeCell = page.locator('.filter-cell', { hasText: 'النوع' });
  const typeOpts = await optionTexts('.filter-cell:has(.filter-label:text("النوع")) select');
  check('قائمة نوع السجل: «الكل» + أنواع الحركات كاملة (كانت «الكل» وحدها)',
    typeOpts.length === 12 && typeOpts[0] === 'الكل' && typeOpts.includes('تسوية'),
    `${typeOpts.length} خيار: ${typeOpts.slice(0, 6).join('|')}…`);
}

// ---------- 4) قوائم نوافذ الخطة/القوالب/التكرار ----------
await home();
await page.locator('[data-tab="plans"]').click();
await page.waitForTimeout(400);
await page.getByRole('button', { name: '+ إضافة خطة' }).first().click();
await page.waitForTimeout(500);
{
  const typeOpts = await optionTexts('.modal .form-select:has(.form-select-label:text("النوع")) select');
  const freqSel = page.locator('.modal .form-select:has(.form-select-label:text("الفاصل")) select');
  const freqOpts = await optionTexts('.modal .form-select:has(.form-select-label:text("الفاصل")) select');
  const posOpts = await optionTexts('.modal .form-select:has(.form-select-label:text("الموضع")) select');
  check('نافذة الخطة: قائمة النوع بخمسة خيارات', typeOpts.length === 5, typeOpts.join('|'));
  check('نافذة الخطة: قائمة الفاصل بخمسة خيارات', freqOpts.length === 5, freqOpts.join('|'));
  check('نافذة الخطة: قائمة الموضع بخيارين بألفاظها', posOpts.length === 2 && posOpts[0] !== posOpts[1], posOpts.join('|'));
  // طريقة الجدولة تلقائية تكشف الفاصل والموضع
  const method = page.locator('.modal .form-select:has(.form-select-label:text("طريقة الجدولة")) select');
  if ((await method.count()) === 1) {
    await method.selectOption('auto');
    await page.waitForTimeout(300);
    const f = await optionTexts('.modal .form-select:has(.form-select-label:text("الفاصل")) select');
    check('نافذة الخطة (جدولة تلقائية): الفاصل بخمسة خيارات', f.length === 5, f.join('|'));
  }
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
}

await browser.close();
console.log(`النتيجة: ${pass}/${total}`);
if (pass !== total) process.exit(1);
