// مسح (2.30.0): هل في التطبيق قائمة منسدلة بلا خيارات؟ يفتح الشاشات
// والنوافذ الرئيسية ويعدّ خيارات كل <select> مع تسمية الحول الذي يضمّه.
// موضع الاكتشاف: Object.keys() على دالة تسميات (حُوّلت الخرائط إلى دوال في
// 2.19.0 لتتبع اللغة) يرجع قائمة فارغة فتُرسم القائمة بلا خيارات.
import { chromium } from 'playwright';

const BASE = process.env.APP_URL ?? 'http://localhost:5173';

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await context.newPage();
page.setDefaultTimeout(10_000);

await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(800);
await page.evaluate(async () => {
  const onb = await import('/src/services/onboardingService.ts');
  await onb.completeOnboarding({
    currency: { name: 'ريال سعودي', code: 'SAR', symbol: 'ر.س', decimalPlaces: 2 },
    walletName: 'المحفظة الرئيسية', initialBalance: 1000, firstDayOfWeek: 0, themeMode: 'light',
  });
  const p = await import('/src/services/personService.ts');
  await p.createPerson({ name: 'أحمد' });
});
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(800);

const dump = async (where) => {
  const rows = await page.evaluate(() =>
    [...document.querySelectorAll('select')].map((s) => {
      const cell = s.closest('.filter-cell, .form-select, .settings-field, label');
      const label = cell ? (cell.querySelector('.filter-label, .form-select-label, .settings-field-label, span')?.textContent ?? '').trim() : '';
      return `${label || s.id || s.className} => ${s.options.length} خيار`;
    }),
  );
  console.log(`--- ${where}: ${rows.length} قائمة`);
  for (const r of rows) console.log(`    ${r}`);
};
const home = async () => {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
};

for (const tab of ['plans', 'debts', 'budget', 'reports']) {
  await home();
  const el = page.locator(`[data-tab="${tab}"]`);
  if ((await el.count()) === 0) {
    console.log(`--- تبويب ${tab}: غير موجود`);
    continue;
  }
  await el.first().click();
  await page.waitForTimeout(500);
  await dump(`تبويب ${tab}`);
}
const tabs = await page.locator('[data-tab]').evaluateAll((els) => els.map((e) => e.getAttribute('data-tab')));
console.log('التبويبات:', JSON.stringify(tabs));

await home();
await page.locator('.main-card-view-all').nth(1).click();
await page.waitForTimeout(500);
await dump('سجل الحركات');
await page.keyboard.press('Escape');

await home();
await page.locator('.main-card-view-all').first().click();
await page.waitForTimeout(500);
await dump('نظرة المحافظ');

for (const title of ['+ إضافة خطة']) {
  await home();
  await page.locator('[data-tab="plans"]').click();
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: title }).first().click();
  await page.waitForTimeout(500);
  await dump(`نافذة ${title}`);
}

await home();
await page.locator('.top-bar-settings').click();
await page.waitForTimeout(500);
for (let i = 0; i < 5; i++) {
  await page.locator('.settings-tab').nth(i).click();
  await page.waitForTimeout(400);
  await dump(`الإعدادات — تبويب ${i}`);
}

await browser.close();
