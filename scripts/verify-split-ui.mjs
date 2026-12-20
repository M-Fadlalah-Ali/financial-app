// فحص برمجي لوضع الفاتورة (2.22.0): العناصر والنصوص والأصناف والحفظ والسجل.
import { chromium } from 'playwright';

const BASE = 'http://localhost:5173';
const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
});
page.setDefaultTimeout(12_000);

let pass = 0;
let total = 0;
const check = (k, v) => {
  total++;
  const ok = v !== false && v !== '' && v !== undefined && v !== 0 && v !== null;
  if (ok) pass++;
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${k}: ${String(v)}`);
};

// البذر: إتمام الترحيب (نمط أداة اللقطات).
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(800);
await page.evaluate(async () => {
  const onb = await import('/src/services/onboardingService.ts');
  await onb.completeOnboarding({
    currency: { name: 'ريال سعودي', code: 'SAR', symbol: 'ر.س', decimalPlaces: 2 },
    walletName: 'المحفظة الرئيسية',
    initialBalance: 500, // ٥٠٠٫٠٠ — وحدات العرض كما يكتبها المستخدم
    firstDayOfWeek: 0,
    themeMode: 'light',
  });
});
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(800);

// 1) نافذة الحركة
await page.getByRole('button', { name: /إضافة حركة/ }).first().click();
await page.waitForTimeout(600);
check('مفتاح وضع الفاتورة ظاهر', await page.locator('.tx-split-toggle').isVisible());

await page.locator('.tx-split-toggle input[type="checkbox"]').check();
await page.waitForTimeout(300);
check('حقل الإجمالي ظاهر', await page.locator('#tx-split-total').isVisible());
check('حقل المبلغ المفرد مخفي', (await page.locator('#tx-amount').count()) === 0);

await page.locator('#tx-split-total').fill('150');
await page.locator('#tx-split-amount-0').fill('70');
await page.locator('#tx-split-amount-1').fill('50');
await page.getByRole('button', { name: /إضافة بند/ }).click();
await page.waitForTimeout(200);
await page.locator('#tx-split-amount-2').fill('30');
await page.waitForTimeout(400);

check('الشريط أخضر (متطابق)', (await page.locator('.tx-split-sum.ok').count()) === 1);
check(
  'زر الحفظ مفعّل عند التطابق',
  await page.getByRole('button', { name: /حفظ/ }).first().isEnabled(),
);

// 2) كسر التطابق
await page.locator('#tx-split-total').fill('200');
await page.waitForTimeout(300);
check('الشريط غير أخضر عند الاختلاف', (await page.locator('.tx-split-sum:not(.ok)').count()) === 1);
check(
  'زر الحفظ معطّل عند الاختلاف',
  !(await page.getByRole('button', { name: /حفظ/ }).first().isEnabled()),
);

// 3) الحفظ الصحيح
await page.locator('#tx-split-total').fill('150');
await page.waitForTimeout(300);
await page.getByRole('button', { name: /حفظ وخروج/ }).first().click();
await page.waitForTimeout(1200);

const dbState = await page.evaluate(async () => {
  const { db } = await import('/src/db/database.ts');
  const rows = await db.table('financialEvents').toArray();
  return {
    withGroup: rows.filter((r) => r.eventGroupId !== undefined).length,
  };
});
check('قاعدة البيانات: 3 بنود بمجموعة', dbState.withGroup === 3);

const errBar = await page
  .locator('.modal-error-bar, .form-error')
  .first()
  .textContent()
  .catch(() => '');
check('لا رسالة خطأ بعد الحفظ', errBar === '' || errBar === undefined);
console.log('--- رسالة الخطأ الكاملة:', JSON.stringify(errBar));

// 4) سجل الأحداث: الشارة والإزاحة
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
// «عرض الكل» محصور في بطاقة حركات اليوم: منذ 2.26.0 للرئيسية زر بالاسم
// نفسه في بطاقة المحافظ.
await page.locator('.main-card', { hasText: 'حركات اليوم' }).getByRole('button', { name: /عرض الكل/ }).click();
await page.waitForTimeout(700);
const badge = await page
  .locator('.event-split-badge')
  .first()
  .textContent()
  .catch(() => '(لا شارة)');
check('شارة الفاتورة', String(badge).includes('فاتورة'));
check('بنود تالية بإزاحة', (await page.locator('.event-split-child').count()) === 2);
console.log('--- عدد الشارات:', await page.locator('.event-split-badge').count());

// 5) محرر الفاتورة
await page.locator('.event-split-badge').first().click().catch(() => {});
await page.waitForTimeout(800);
const editTitle = await page
  .locator('.modal-title')
  .first()
  .textContent()
  .catch(() => '(لم يفتح)');
check('عنوان المحرر يذكر البنود', String(editTitle).includes('٣') || String(editTitle).includes('3'));
console.log('--- نص العنوان الفعلي:', JSON.stringify(editTitle));
check('بنود المحرر قابلة للتحرير', (await page.locator('.tx-split-row').count()) === 3);

await browser.close();
console.log(`\n${pass}/${total}`);
process.exit(pass === total ? 0 : 1);
