// فحص وظيفي (2.30.0 — توحيد «تراجع» وتأكيد أرشفة الخطة والوسم): يبذر وسماً
// وخطة نشطة وخطة مجمّدة وحركة، ويثبت على متصفح حقيقي:
//  1) أرشفة الوسم (كانت فورية بلا تأكيد): نص باسم الوسم وزرا «أرشفة»/«تراجع»،
//     والتراجع يُبقيه، والأرشفة تنقله إلى قسم المؤرشف.
//  2) أرشفة الخطة النشطة باسمها مع تنبيه التجميد، والمجمّدة بلا تنبيه،
//     والتراجع يُبقيها، والأرشفة تُجمّد النشطة وتقفلها.
//  3) تأكيد ليس للأرشفة (حذف حركة) صار زرّه الثاني «تراجع» أيضاً.
//  4) نافذة نموذج تبقى على «إلغاء».
//  5) الإنجليزية: Cancel.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = process.env.SHOTS_DIR ?? '/home/z/my-project/logs/qa-archive-confirm';
mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
});
const page = await context.newPage();
page.setDefaultTimeout(12_000);

let pass = 0;
let total = 0;
const check = (k, ok, detail = '') => {
  total++;
  if (ok === true) pass++;
  console.log(`${ok === true ? 'PASS' : 'FAIL'} | ${k}${detail ? `: ${detail}` : ''}`);
};

const setLang = async (lang) => {
  await page.evaluate(async (l) => {
    const s = await import('/src/services/settingsService.ts');
    await s.setLanguage(l);
  }, lang);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(700);
};

const openSettings = async (tabIndex = 0) => {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await page.locator('.top-bar-settings').click();
  await page.waitForTimeout(500);
  if (tabIndex > 0) {
    await page.locator('.settings-tab').nth(tabIndex).click();
    await page.waitForTimeout(400);
  }
};
// قائمة الخطط لا تُفتح إلا على الخطط النشطة: مرشح الحالة فيها بلا خيارات
// (عيب منذ 2.19.0، مُبلَّغ عنه بلا أمر إصلاح) فلا طريق إلى المجمّدة منه.
// لذلك تُجمَّد الخطة من شاشة تفاصيلها وهي مفتوحة (زر «تجميد»).
const openPlans = async (name) => {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await page.locator('[data-tab="plans"]').click();
  await page.waitForTimeout(500);
  await page.locator('.plan-row', { hasText: name }).first().click();
  await page.waitForTimeout(600);
};
const overlay = () => page.locator('.modal-overlay').last();
const overlayText = async () => (await overlay().locator('.modal-body').innerText()).trim();
const overlayButtons = async () => {
  const ov = overlay();
  return {
    action: (await ov.locator('.modal-btn.primary, .modal-btn.danger').innerText()).trim(),
    second: (await ov.locator('.modal-btn.secondary').innerText()).trim(),
  };
};
const dbTag = (name) =>
  page.evaluate(async (n) => {
    const { db } = await import('/src/db/database.ts');
    const tg = (await db.table('tags').toArray()).find((x) => x.name === n);
    return tg ? tg.isArchived === true : null;
  }, name);
const dbPlan = (name) =>
  page.evaluate(async (n) => {
    const { db } = await import('/src/db/database.ts');
    const p = (await db.table('financialPlans').toArray()).find((x) => x.name === n);
    return p ? { archived: p.isArchived === true, status: p.status } : null;
  }, name);

// ---------- البذر ----------
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(800);
// 2.31.0: الفحص يزرع لغته بنفسه — قاعدة التطوير قد تُترك إنجليزية
// بترحيب مفتوح من فحوص لغة الجهاز.
await page.evaluate(async () => {
  const onb0 = await import('/src/services/onboardingService.ts');
  if (!(await onb0.isOnboardingDone())) {
    await indexedDB.deleteDatabase('AppDatabase');
  }
});
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(900);
await page.evaluate(async () => {
  const s0 = await import('/src/services/settingsService.ts');
  await s0.setLanguage('ar');
  const isoIn = (days) => {
    const dt = new Date();
    dt.setDate(dt.getDate() + days);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  };
  const onb = await import('/src/services/onboardingService.ts');
  await onb.completeOnboarding({
    currency: { name: 'ريال سعودي', code: 'SAR', symbol: 'ر.س', decimalPlaces: 2 },
    walletName: 'المحفظة الرئيسية',
    initialBalance: 0,
    firstDayOfWeek: 0,
    themeMode: 'light',
  });
  const cat = await import('/src/services/categoryService.ts');
  const expense = await cat.createCategory({ name: 'إيجار', type: 'EXPENSE' });
  const ev = await import('/src/services/eventService.ts');
  await ev.createStandardEvent({ type: 'INCOME', walletId: 1, amountStored: 1000 * 10_000, date: isoIn(-1) });
  await ev.createStandardEvent({
    type: 'EXPENSE', walletId: 1, amountStored: 50 * 10_000, date: isoIn(0), categoryId: expense,
  });

  const settings = await import('/src/services/settingsService.ts');
  await settings.setTagsEnabled(true);
  const { TAG_COLORS } = await import('/src/db/types.ts');
  const tag = await import('/src/services/tagService.ts');
  await tag.createTag({ name: 'عمل', color: TAG_COLORS[0] });
  await tag.createTag({ name: 'بيت', color: TAG_COLORS[1] ?? TAG_COLORS[0] });

  const plan = await import('/src/services/planService.ts');
  await plan.createPlan({
    name: 'قسط الجهاز', type: 'installment', currencyId: 1, totalAmountStored: 300 * 10_000,
    walletSourceId: 1, scheduleMethod: 'manual',
    initialPayments: [{ expectedDate: isoIn(10), expectedAmountStored: 300 * 10_000 }],
  });
  await plan.createPlan({
    name: 'ادخار للصيف', type: 'installment', currencyId: 1, totalAmountStored: 500 * 10_000,
    walletSourceId: 1, scheduleMethod: 'manual',
    initialPayments: [{ expectedDate: isoIn(10), expectedAmountStored: 500 * 10_000 }],
  });
  await plan.createPlan({
    name: 'مشروع صغير', type: 'installment', currencyId: 1, totalAmountStored: 200 * 10_000,
    walletSourceId: 1, scheduleMethod: 'manual',
    initialPayments: [{ expectedDate: isoIn(10), expectedAmountStored: 200 * 10_000 }],
  });
});

// ---------- 1) الوسم ----------
await openSettings();
const tagRow = (name) => page.locator('.tag-manage-row').filter({ hasText: name });
await tagRow('عمل').getByRole('button', { name: /^أرشفة$/ }).click();
await page.waitForTimeout(400);
check('الوسم: تأكيد يذكر اسم الوسم', (await overlayText()).startsWith('أرشفة وسم ‹عمل›؟'), (await overlayText()).slice(0, 30));
check('الوسم: معنى الأرشفة كاملاً (يُخفى من المنتقي / يبقى على حركاته / الاسترجاع)',
  (await overlayText()).includes('يُخفى من المنتقي ويبقى على حركاته السابقة، ويمكنك استعادته لاحقاً.'), await overlayText());
check('الوسم: الزران «أرشفة» و«تراجع»',
  JSON.stringify(await overlayButtons()) === JSON.stringify({ action: 'أرشفة', second: 'تراجع' }),
  JSON.stringify(await overlayButtons()));
await page.screenshot({ path: `${SHOTS}/tag-archive-confirm-ar.png` });
await overlay().locator('.modal-btn.secondary').click();
await page.waitForTimeout(400);
check('الوسم: «تراجع» يغلق التأكيد ويُبقي الوسم نشطاً',
  (await page.locator('.modal-overlay').count()) === 0 && (await dbTag('عمل')) === false);
await tagRow('عمل').getByRole('button', { name: /^أرشفة$/ }).click();
await page.waitForTimeout(300);
await overlay().locator('.modal-btn.primary').click();
await page.waitForTimeout(500);
check('الوسم: «أرشفة» يؤرشف فعلاً',
  (await dbTag('عمل')) === true && (await page.locator('.modal-overlay').count()) === 0);
check('الوسم: انتقل إلى قسم المؤرشف بوصف الأرشفة وزر «استرجاع»',
  (await page.locator('.tag-manage-sub', { hasText: 'سيُخفى الوسم من المنتقي' }).count()) === 1 &&
  (await tagRow('عمل').getByRole('button', { name: /^استرجاع$/ }).count()) === 1);

// 2.31.0: حذف الوسم بتأكيد التطبيق — كان بتأكيد المتصفح الأصلي
await tagRow('بيت').getByRole('button', { name: /^حذف$/ }).click();
await page.waitForTimeout(400);
check('حذف الوسم (2.31.0): تأكيد التطبيق باسم الوسم وزران «حذف»/«تراجع»',
  (await overlayText()).startsWith('حذف الوسم ‹بيت›؟') &&
  JSON.stringify(await overlayButtons()) === JSON.stringify({ action: 'حذف', second: 'تراجع' }),
  `${(await overlayText()).slice(0, 30)} ${JSON.stringify(await overlayButtons())}`);
await overlay().locator('.modal-btn.secondary').click();
await page.waitForTimeout(300);
check('حذف الوسم: «تراجع» لا يحذف',
  (await page.locator('.modal-overlay').count()) === 0 && (await dbTag('بيت')) === false);
await page.screenshot({ path: `${SHOTS}/tag-delete-confirm-ar.png` });

// ---------- 2) الخطة النشطة ----------
await openPlans('قسط الجهاز');
await page.locator('.debt-actions .modal-btn', { hasText: /^أرشفة$/ }).first().click();
await page.waitForTimeout(400);
check('الخطة النشطة: تأكيد باسمها وتنبيه التجميد',
  (await overlayText()).startsWith('أرشفة خطة ‹قسط الجهاز›؟ ستُجمَّد تلقائياً'), (await overlayText()).slice(0, 40));
check('الخطة النشطة: المعنى كاملاً (القراءة فقط / تختفي / التاريخ / الاسترجاع)',
  (await overlayText()).includes('وتصبح للقراءة فقط وتختفي من القوائم، ويبقى تاريخها كاملاً في التقارير، ويمكنك استعادتها لاحقاً.'),
  await overlayText());
check('الخطة النشطة: الزران «أرشفة» و«تراجع»',
  JSON.stringify(await overlayButtons()) === JSON.stringify({ action: 'أرشفة', second: 'تراجع' }),
  JSON.stringify(await overlayButtons()));
await page.screenshot({ path: `${SHOTS}/plan-archive-confirm-ar.png` });
await overlay().locator('.modal-btn.secondary').click();
await page.waitForTimeout(400);
check('الخطة النشطة: «تراجع» يُبقيها نشطة غير مؤرشفة',
  (await page.locator('.modal-overlay').count()) === 0 &&
  JSON.stringify(await dbPlan('قسط الجهاز')) === JSON.stringify({ archived: false, status: 'active' }),
  JSON.stringify(await dbPlan('قسط الجهاز')));
await page.locator('.debt-actions .modal-btn', { hasText: /^أرشفة$/ }).first().click();
await page.waitForTimeout(300);
await overlay().locator('.modal-btn.primary').click();
await page.waitForTimeout(600);
check('الخطة النشطة: «أرشفة» يؤرشفها ويجمّدها فعلاً',
  JSON.stringify(await dbPlan('قسط الجهاز')) === JSON.stringify({ archived: true, status: 'frozen' }),
  JSON.stringify(await dbPlan('قسط الجهاز')));
check('الخطة النشطة: الشاشة صارت للقراءة فقط بزر «إلغاء الأرشفة»',
  (await page.locator('.debt-actions .modal-btn', { hasText: /^إلغاء الأرشفة$/ }).count()) === 1 &&
  (await page.locator('.debt-actions .modal-btn', { hasText: /^أرشفة$/ }).count()) === 0);

// ---------- 2-ب) الخطة المجمّدة ----------
await openPlans('ادخار للصيف');
await page.locator('.debt-actions .modal-btn', { hasText: /^تجميد$/ }).first().click();
await page.waitForTimeout(600);
check('التمهيد: «تجميد» يجمد الخطة في شاشة تفاصيلها المفتوحة',
  JSON.stringify(await dbPlan('ادخار للصيف')) === JSON.stringify({ archived: false, status: 'frozen' }),
  JSON.stringify(await dbPlan('ادخار للصيف')));
await page.locator('.debt-actions .modal-btn', { hasText: /^أرشفة$/ }).first().click();
await page.waitForTimeout(400);
check('الخطة المجمّدة: تأكيد باسمها بلا تنبيه التجميد',
  (await overlayText()).startsWith('أرشفة خطة ‹ادخار للصيف›؟ تصبح للقراءة فقط') &&
  !(await overlayText()).includes('تُجمَّد'),
  (await overlayText()).slice(0, 40));
await overlay().locator('.modal-btn.secondary').click();
await page.waitForTimeout(400);
check('الخطة المجمّدة: «تراجع» يُبقيها مجمّدة غير مؤرشفة',
  JSON.stringify(await dbPlan('ادخار للصيف')) === JSON.stringify({ archived: false, status: 'frozen' }),
  JSON.stringify(await dbPlan('ادخار للصيف')));

// ---------- 3) تأكيد ليس للأرشفة: حذف حركة ----------
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(700);
await page.locator('.main-card-view-all').nth(1).click();
await page.waitForTimeout(600);
await page.locator('.event-row').first().click();
await page.waitForTimeout(500);
const formCancel = page.locator('.modal-overlay').last().locator('.modal-btn.secondary', { hasText: /^إلغاء$/ });
check('نافذة تعديل الحركة (نموذج) تبقى على «إلغاء»', (await formCancel.count()) === 1);
await page.locator('.modal-overlay').last().locator('.modal-btn.danger', { hasText: /^حذف$/ }).click();
await page.waitForTimeout(400);
check('تأكيد الحذف: زرّاه «حذف» و«تراجع»',
  JSON.stringify(await overlayButtons()) === JSON.stringify({ action: 'حذف', second: 'تراجع' }),
  JSON.stringify(await overlayButtons()));
await page.screenshot({ path: `${SHOTS}/delete-confirm-ar.png` });
await overlay().locator('.modal-btn.secondary').click();
await page.waitForTimeout(300);
check('تأكيد الحذف: «تراجع» يعيد إلى نافذة الحركة ولا يحذف',
  (await page.locator('.modal-overlay').count()) === 1 &&
  (await page.locator('.event-row').count()) === 2);
await page.keyboard.press('Escape');
await page.waitForTimeout(300);

// ---------- 4) الإنجليزية ----------
await setLang('en');
await openSettings();
await tagRow('بيت').getByRole('button', { name: /^Archive$/ }).click();
await page.waitForTimeout(400);
check('الإنجليزية (وسم): النص بالاسم والزران Archive/Cancel',
  (await overlayText()).startsWith('Archive the tag ‹بيت›?') &&
  JSON.stringify(await overlayButtons()) === JSON.stringify({ action: 'Archive', second: 'Cancel' }),
  `${(await overlayText()).slice(0, 30)} ${JSON.stringify(await overlayButtons())}`);
await overlay().locator('.modal-btn.secondary').click();
await page.waitForTimeout(300);
check('الإنجليزية (وسم): Cancel لا يؤرشف', (await dbTag('بيت')) === false);

await openPlans('مشروع صغير');
await page.locator('.debt-actions .modal-btn', { hasText: /^Archive$/ }).first().click();
await page.waitForTimeout(400);
check('الإنجليزية (خطة نشطة): النص بالاسم وتنبيه التجميد والزران Archive/Cancel',
  (await overlayText()).startsWith('Archive the plan ‹مشروع صغير›? It is frozen automatically') &&
  JSON.stringify(await overlayButtons()) === JSON.stringify({ action: 'Archive', second: 'Cancel' }),
  `${(await overlayText()).slice(0, 50)} ${JSON.stringify(await overlayButtons())}`);
await overlay().locator('.modal-btn.secondary').click();
await page.waitForTimeout(300);
await setLang('ar');

console.log(`\n${pass}/${total} فحوص ناجحة`);
await browser.close();
process.exit(pass === total ? 0 : 1);
