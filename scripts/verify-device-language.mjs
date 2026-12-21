// فحص وظيفي (2.31.0 — البند 4): البدء بلغة الجهاز وأسماء العملات بالإنجليزية.
// الجزء الأول: أول تشغيل على جهاز لغته الإنجليزية يفتح الترحيب بالإنجليزية
// (وبالعربية على جهاز لغته الفرنسية مثلاً)، واختيار المستخدم المحفوظ يظل
// هو الحكم بعدها. الجزء الثاني: قائمة العملات تعرض أسماء إنجليزية في
// الواجهة الإنجليزية وبحث يقبل الاسمين. بمنهج verify-bars.mjs.
// الترتيب: قسم الجهاز الفرنسي أولاً (قاعدة نظيفة)، ثم الإنجليزي؛ وبينهما
// تُحذف قاعدة IndexedDB ليصبح كل قسم «أول تشغيل» حقيقياً.
import { chromium } from 'playwright';

const BASE = process.env.APP_URL ?? 'http://localhost:5173';
const resetDb = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.deleteDatabase('AppDatabase');
        req.onsuccess = () => resolve(true);
        req.onerror = () => reject(req.error);
        req.onblocked = () => resolve(true);
      }),
  );

const browser = await chromium.launch();
let pass = 0;
let total = 0;
const check = (k, ok, detail = '') => {
  total++;
  if (ok === true) pass++;
  console.log(`${ok === true ? 'PASS' : 'FAIL'} | ${k}${detail ? `: ${detail}` : ''}`);
};

// ---------- 1) جهاز غير إنجليزي (فرنسي): الترحيب بالعربية ----------
{
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    locale: 'fr-FR',
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(12_000);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  await resetDb(page);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  check('جهاز فرنسي: الترحيب يبدأ بالعربية (غير الإنجليزية → العربية)',
    (await page.locator('.onb-lang-btn[lang="ar"]').getAttribute('aria-pressed')) === 'true' &&
      (await page.evaluate(() => document.documentElement.dir)) === 'rtl',
    `dir=${await page.evaluate(() => document.documentElement.dir)}`);
  // المستخدم يستطيع التقليب يدوياً كما كان
  await page.locator('.onb-lang-btn[lang="en"]').click();
  await page.waitForTimeout(900);
  check('جهاز فرنسي: صف اللغة يعمل — التقليب إلى الإنجليزية بيد المستخدم',
    (await page.evaluate(() => document.documentElement.dir)) === 'ltr');
  await ctx.close();
}

// ---------- 2) جهاز إنجليزي: الترحيب يبدأ بالإنجليزية ----------
{
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    locale: 'en-US',
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(12_000);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  await resetDb(page);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  check('جهاز إنجليزي: الترحيب بالإنجليزية (العنوان والاتجاه)',
    (await page.locator('.onboarding-title').innerText()).includes('Welcome') &&
      (await page.locator('.onb-lang-btn[lang="en"]').getAttribute('aria-pressed')) === 'true' &&
      (await page.evaluate(() => document.documentElement.dir)) === 'ltr',
    await page.locator('.onboarding-title').innerText());
  check('جهاز إنجليزي: سطر الثقة بالإنجليزية (تغطية الترحيب كله)',
    (await page.locator('.onb-privacy').innerText()).includes('only'),
    (await page.locator('.onb-privacy').innerText()).slice(0, 70));
  // قائمة العملات بالإنجليزية
  await page.locator('#onb-currency').click();
  await page.waitForTimeout(400);
  const row = await page.locator('.onb-currency-row', { hasText: 'Syrian pound' }).count();
  check('قائمة العملات بالإنجليزية: Syrian pound بالاسم الإنجليزي', row === 1);
  const arabicName = await page.locator('.onb-currency-row', { hasText: 'الليرة السورية' }).count();
  check('قائمة العملات بالإنجليزية: الاسم العربي لا يظهر صفاً منفصلاً', arabicName === 0);
  // البحث بالإنجليزية والعربية معاً
  await page.locator('.onb-search').fill('Kuwaiti dinar');
  await page.waitForTimeout(300);
  const searchRows = await page.locator('.onb-currency-row').count();
  check('البحث بالاسم الإنجليزي يجد الدينار الكويتي وحده', searchRows === 1, `rows=${searchRows}`);
  await page.locator('.onb-search').fill('دينار');
  await page.waitForTimeout(300);
  const searchRowsAr = await page.locator('.onb-currency-row').count();
  check('البحث بالاسم العربي يعمل أيضاً في الواجهة الإنجليزية', searchRowsAr >= 3, `rows=${searchRowsAr}`);
  // إتمام الترحيب بالإنجليزية: التصنيفات الجاهزة إنجليزية
  await page.locator('.onb-search').fill('');
  await page.waitForTimeout(200);
  await page.locator('.onb-currency-row', { hasText: 'Saudi riyal' }).first().click();
  await page.waitForTimeout(400);
  check('اختيار العملة يعرض الاسم الإنجليزي في زر الترحيب',
    ((await page.locator('#onb-currency').textContent()) ?? '').includes('SAR'));
  await page.locator('#onb-first-day').selectOption('0');
  await page.locator('#onb-wallet-name').fill('Cash box');
  await page.locator('.onb-start').click();
  await page.waitForTimeout(1200);
  const cats = await page.evaluate(async () => {
    const cs = await import('/src/services/categoryService.ts');
    return (await cs.listCategories()).slice(0, 3).map((c) => c.name);
  });
  check('إتمام الترحيب بالإنجليزية: التصنيفات الجاهزة إنجليزية', cats.every((c) => /^[A-Za-z]/.test(c)), cats.join(','));
  // بعد الحفظ: إعادة التشغيل تبقي الإنجليزية (قُدْمة المحفوظ)
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  check('بعد الإتمام: التطبيق يبقى بالإنجليزية بعد إعادة التحميل',
    (await page.evaluate(() => document.documentElement.dir)) === 'ltr');
  await ctx.close();
}

// ---------- 3) جهاز عربي: الترحيب بالعربية (الافتراضي كما كان) ----------
{
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: 'ar-SA',
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(12_000);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  await resetDb(page);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  check('جهاز عربي: الترحيب بالعربية كما كان',
    (await page.locator('.onb-lang-btn[lang="ar"]').getAttribute('aria-pressed')) === 'true');
  // يُترك الترحيب مكتمللاً بالعربية: قاعدة التطوير تعود عربية كاملة لمن
  // يجيء من الفحوص بعده (فحوص البذر تفترض العربية).
  await page.locator('#onb-currency').click();
  await page.waitForTimeout(400);
  await page.locator('.onb-currency-row', { hasText: 'SAR' }).first().click();
  await page.waitForTimeout(300);
  await page.locator('#onb-first-day').selectOption('0');
  await page.locator('.onb-start').click();
  await page.waitForTimeout(1200);
  check('جهاز عربي: بعد الإتمام التطبيق بالعربية والترحيب مغلق',
    (await page.evaluate(() => document.documentElement.dir)) === 'rtl' &&
      (await page.locator('.main-card').count()) >= 1);
  await ctx.close();
}

await browser.close();
console.log(`النتيجة: ${pass}/${total}`);
if (pass !== total) process.exit(1);

