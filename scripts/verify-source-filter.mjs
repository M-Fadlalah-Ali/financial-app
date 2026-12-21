// فحص وظيفي (2.30.0 — مرشح «المصدر» في سجل الحركات): يبذر حركتين يدويتين
// وحركتين مولّدتين (دفعة خطة، وتسجيل قاعدة متكررة) ويثبت على متصفح حقيقي:
//  1) خانة «المصدر» في صف المرشحات بقيمها الثلاث، في اللغتين.
//  2) شارة «مولّد آلياً» على الحركات المولّدة وحدها.
//  3) المرشح يُظهر المولّد فقط، ثم اليدوي فقط، ويتشارك مع مرشح المبلغ.
//  4) علامة «مختارة» على الخانة حين يكون المرشح فعالاً.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = process.env.SHOTS_DIR ?? '/home/z/my-project/logs/qa-source';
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
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(700);
};

const openLog = async () => {
  await page.locator('.main-card-view-all').nth(1).click();
  await page.waitForTimeout(600);
};

const sourceCell = (label) =>
  page.locator('.filters-row .filter-cell').filter({ has: page.locator('.filter-label', { hasText: label }) });
const sourceSelect = (label) => sourceCell(label).locator('select');
const rowCount = () => page.locator('.event-row').count();
const badgeCount = () => page.locator('.event-row .source-badge').count();
// يُعرَّف الصف بمبلغه (الصف يعرض اسم التصنيف إن وُجد بدل الملاحظة). والأرقام
// في العربية هندية (٣٠٠٫٠٠) فتُطبَّع قبل المقارنة.
const rowTexts = () =>
  page.locator('.event-row').evaluateAll((rows) =>
    rows.map((r) =>
      r.innerText
        .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
        .replace(/٫/g, '.'),
    ),
  );
const amountVisible = async (text) => (await rowTexts()).some((t) => t.includes(text));

// ---------- البذر ----------
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(800);
await page.evaluate(async () => {
  const isoDaysAgo = (days) => {
    const dt = new Date();
    dt.setDate(dt.getDate() - days);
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
  const today = new Date().toISOString().slice(0, 10);
  const past = isoDaysAgo(10);

  const ev = await import('/src/services/eventService.ts');
  // الدخل أولاً وبتاريخ قديم: المحفظة لا تسمح بالسالب، والرصيد يُحسب تاريخياً،
  // والمصروفات بعده من رصيدها
  await ev.createStandardEvent({
    type: 'INCOME', walletId: 1, amountStored: 1000 * 10_000, date: isoDaysAgo(35), notes: 'يدوي-دخل',
  });
  await ev.createStandardEvent({
    type: 'EXPENSE', walletId: 1, amountStored: 50 * 10_000, date: today,
    categoryId: expense, notes: 'يدوي-مصروف',
  });

  // مولّد 1: دفعة خطة (300)
  const plan = await import('/src/services/planService.ts');
  const planId = await plan.createPlan({
    name: 'قسط الجهاز',
    type: 'installment',
    currencyId: 1,
    totalAmountStored: 300 * 10_000,
    walletSourceId: 1,
    scheduleMethod: 'manual',
    initialPayments: [{ expectedDate: past, expectedAmountStored: 300 * 10_000 }],
  });
  const payments = await plan.listPlanPayments(planId);
  await plan.executePlanPayment({
    planPaymentId: payments[0].id,
    walletId: 1,
    date: past,
    direction: 'pay',
    accountingNature: 'expense',
    categoryId: expense,
    notes: 'مولّد-خطة',
  });

  // مولّد 2: تسجيل قاعدة متكررة (100)
  const rec = await import('/src/services/recurringService.ts');
  const ruleId = await rec.createRecurringTransaction({
    name: 'إيجار شهري',
    type: 'EXPENSE',
    amount: 100 * 10_000,
    currencyId: 1,
    walletSourceId: 1,
    categoryId: expense,
    frequency: 'monthly',
    position: 'first',
    startDate: isoDaysAgo(35),
  });
  await rec.recordDueRecurring(ruleId, today);
});
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(800);
await openLog();
// نطاق التاريخ «الكل»: الدخل مؤرّخ قبل 35 يوماً فيخرج عن «هذا الشهر» أحياناً
await page.locator('.filters-row .filter-select').first().selectOption('all');
await page.waitForTimeout(300);

// ---------- 1) الخانة ----------
const options = await sourceSelect('المصدر').locator('option').allInnerTexts();
check('خانة «المصدر» بقيمها الثلاث: الكل / يدوي / مولّد آلياً',
  JSON.stringify(options) === JSON.stringify(['الكل', 'يدوي', 'مولّد آلياً']), JSON.stringify(options));
check('الخانة بعد «النوع» مباشرة في صف المرشحات',
  (await page.locator('.filters-row .filter-cell').filter({ hasText: 'النوع' }).evaluate((el) => {
    const labels = [...document.querySelectorAll('.filters-row .filter-cell .filter-label')].map((x) => x.textContent);
    return labels.indexOf('المصدر') === labels.indexOf('النوع') + 1;
  })));
check('بلا مرشح: لا علامة «مختارة»', !(await sourceSelect('المصدر').evaluate((el) => el.classList.contains('selected'))));

// ---------- 2) الشارة ----------
const baseline = await rowCount();
const badges = await badgeCount();
check('بلا مرشح: الحركات الأربع ظاهرة', baseline === 4, `rows=${baseline}`);
check('شارة «مولّد آلياً» على المولّدتين وحدهما', badges === 2, `badges=${badges}`);
const badgeTexts = await page.locator('.event-row .source-badge').allInnerTexts();
check('نص الشارة «مولّد آلياً»', badgeTexts.every((x) => x.trim() === 'مولّد آلياً'), JSON.stringify(badgeTexts));
const badgeTitle = await page.locator('.event-row .source-badge').first().getAttribute('title');
check('الشارة تحمل اسمها لقارئ الشاشة (title)', badgeTitle === 'مولّد آلياً', `${badgeTitle}`);

// ---------- 3) الترشيح ----------
await sourceSelect('المصدر').selectOption('generated');
await page.waitForTimeout(300);
check('«مولّد آلياً»: الصفان المولّدان فقط، وبشاراتهما',
  (await rowCount()) === 2 && (await badgeCount()) === 2, `rows=${await rowCount()}, badges=${await badgeCount()}`);
check('«مولّد آلياً»: اليدويتان غابتا (50 و1000)',
  !(await amountVisible('50.00')) && !(await amountVisible('1,000.00')));
check('«مولّد آلياً»: علامة «مختارة» على الخانة',
  await sourceSelect('المصدر').evaluate((el) => el.classList.contains('selected')));
await page.screenshot({ path: `${SHOTS}/source-generated.png` });

// مع مرشح المبلغ: من 200 يبقي دفعة الخطة (300) دون القاعدة (100)
await page.locator('.filter-range-input').nth(0).fill('200');
await page.waitForTimeout(300);
check('مع نطاق المبلغ «من 200»: دفعة الخطة وحدها (300)',
  (await rowCount()) === 1 && (await amountVisible('300.00')) && (await badgeCount()) === 1, `rows=${await rowCount()}`);
await page.locator('.filter-range-input').nth(0).fill('');
await page.waitForTimeout(300);

await sourceSelect('المصدر').selectOption('manual');
await page.waitForTimeout(300);
check('«يدوي»: الصفان اليدويان فقط بلا شارة',
  (await rowCount()) === 2 && (await badgeCount()) === 0, `rows=${await rowCount()}, badges=${await badgeCount()}`);
check('«يدوي»: اليدويتان ظاهرتان (50 و1000)',
  (await amountVisible('50.00')) && (await amountVisible('1,000.00')));
check('«يدوي»: المولّدتان غابتا (100 و300)',
  !(await amountVisible('100.00')) && !(await amountVisible('300.00')));

await sourceSelect('المصدر').selectOption('all');
await page.waitForTimeout(300);
check('«الكل»: الأربع تعود', (await rowCount()) === 4, `rows=${await rowCount()}`);

// ---------- 4) الإنجليزية ----------
await setLang('en');
await openLog();
const enOptions = await sourceSelect('Source').locator('option').allInnerTexts();
check('الإنجليزية: Source بقيم All / Manual / Auto',
  JSON.stringify(enOptions) === JSON.stringify(['All', 'Manual', 'Auto']), JSON.stringify(enOptions));
await sourceSelect('Source').selectOption('generated');
await page.waitForTimeout(300);
check('الإنجليزية: المرشح يعمل والشارة Auto',
  (await rowCount()) === 2 && (await page.locator('.event-row .source-badge').first().innerText()).trim() === 'Auto',
  `rows=${await rowCount()}`);
await setLang('ar');

console.log(`\n${pass}/${total} فحوص ناجحة`);
await browser.close();
process.exit(pass === total ? 0 : 1);
