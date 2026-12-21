// مسرح: مواضع أزرار الحاسبة كما تُرى فعلاً (بكسل) في العربية والإنجليزية — أداة تشخيص فقط.
import { chromium } from 'playwright';

const BASE = process.env.APP_URL ?? 'http://localhost:5173';
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
page.setDefaultTimeout(12_000);
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(900);

let dumpSeeded = false;
const dump = async (label) => {
  // بذر أول مرة فقط (قاعدة بيانات جديدة): عبر الخدمات كما في probe-select-options
  if (dumpSeeded !== true) {
    dumpSeeded = true;
    await page.evaluate(async () => {
      const onb = await import('/src/services/onboardingService.ts');
      await onb.completeOnboarding({
        currency: { name: 'ريال سعودي', code: 'SAR', symbol: 'ر.س', decimalPlaces: 2 },
        walletName: 'المحفظة الرئيسية', initialBalance: 1000, firstDayOfWeek: 0, themeMode: 'light',
      });
    });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(900);
  }
  await page.locator('.bar-add').click();
  await page.waitForTimeout(400);
  await page.locator('.amount-field .amount-calc').first().click();
  await page.locator('.calc-grid').waitFor();
  const keys = await page.locator('.calc-key').evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      return { k: e.dataset.key, x: Math.round(r.x), y: Math.round(r.y) };
    }),
  );
  const rows = [];
  for (const k of keys.sort((a, b) => a.y - b.y || a.x - b.x)) {
    if (!rows.length || rows[rows.length - 1][0].y !== k.y) rows.push([]);
    rows[rows.length - 1].push(k);
  }
  console.log(`=== ${label} (visual left→right)`);
  for (const r of rows) console.log(r.map((k) => k.k.padStart(3)).join(' | '));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await page.locator('.modal-close').first().click();
  await page.waitForTimeout(300);
};

await dump('العربية');
await page.evaluate(async () => {
  const s = await import('/src/services/settingsService.ts');
  await s.setLanguage('en');
});
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(800);
await dump('الإنجليزية');
await page.evaluate(async () => {
  const s = await import('/src/services/settingsService.ts');
  await s.setLanguage('ar');
});
await browser.close();
