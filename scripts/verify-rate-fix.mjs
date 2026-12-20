// فحص وظيفي لإصلاح R1 (جولة إصلاح QC 2.23.0): رحلة المستخدم الكاملة —
// إضافة تحويل بين عملتين مختلفتين بسعر صرف صغير (0.0069)، ثم فتح
// «تعديل الحركة» من السجل وحفظه دون لمس السعر، ثم التحقق من قاعدة
// البيانات أن السعر المخزن لم يتغير بالضبط (كان يتحول إلى 0.01 —
// انحراف 44.9% — بالترميز اليدوي القديم Math.round(r*100)/100).
import { chromium } from 'playwright';

const BASE = 'http://localhost:5173';
const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
});
page.setDefaultTimeout(15_000);

let pass = 0;
let total = 0;
const check = (k, v) => {
  total++;
  const ok = v !== false && v !== '' && v !== undefined && v !== 0 && v !== null;
  if (ok) pass++;
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${k}: ${String(v)}`);
};

// البذر: إتمام الترحيب بعملتين — دولار وين ياباني (سعر واقعي صغير).
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(800);
await page.evaluate(async () => {
  const onb = await import('/src/services/onboardingService.ts');
  await onb.completeOnboarding({
    currency: { name: 'دولار أمريكي', code: 'USD', symbol: '$', decimalPlaces: 2 },
    walletName: 'محفظة الدولار',
    initialBalance: 1000, // 1,000.00 دولار كما يكتبها المستخدم
    firstDayOfWeek: 0,
    themeMode: 'light',
  });
  const cur = await import('/src/services/currencyService.ts');
  const jpyId = await cur.createCurrency({
    name: 'ين ياباني',
    code: 'JPY',
    symbol: '¥',
    decimalPlaces: 0,
  });
  const wal = await import('/src/services/walletService.ts');
  await wal.createWallet({
    name: 'محفظة الين',
    currencyId: jpyId,
    initialBalance: 0,
  });
});
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(900);

// 1) فتح نافذة الحركة على تبويب تحويل.
await page.getByRole('button', { name: /إضافة حركة/ }).first().click();
await page.waitForTimeout(600);
await page.getByRole('button', { name: /تحويل/ }).first().click();
await page.waitForTimeout(400);

// 2) تعبئة التحويل: 10$ من محفظة الدولار إلى محفظة الين، والمستلم
//    1,449 ¥ أي بسعر 0.0069 (1449 × 0.0069 ≈ 10).
// التسمية: «الاسم — الرصيد بالعملة» (formatWalletOption). القائمة الأولى
// للمصدر، والثانية للوجهة (القوائم منفصلة في شيفرة النافذة) — نختار من
// كل قائمة خيارها الصحيح بمطابقة الاسم.
const selectInNth = async (nth, namePart) => {
  const s = page.locator('select').nth(nth);
  const opts = await s.locator('option').allTextContents();
  const idx = opts.findIndex((o) => o.includes(namePart));
  if (idx < 0) return false;
  await s.selectOption({ index: idx });
  return true;
};
check('اختيرت محفظة الدولار مصدراً (القائمة 1)', await selectInNth(0, 'محفظة الدولار'));
await page.waitForTimeout(300);
check('اختيرت محفظة الين وجهة (القائمة 2)', await selectInNth(1, 'محفظة الين'));
await page.waitForTimeout(600);

// المبلغ الصادر 10$ (المعرف على <input> مباشرة — AmountField).
await page.locator('#tx-amount').fill('10');
// المبلغ المستلم 1,449 ¥.
await page.locator('#tx-dest-amount').fill('1449');
// سعر الصرف 0.0069.
await page.locator('#tx-rate').fill('0.0069');
await page.waitForTimeout(300);

// 3) الحفظ (زر «حفظ وخروج» يغلق النافذة بعد الحفظ).
await page.getByRole('button', { name: /حفظ وخروج/ }).click();
await page.waitForTimeout(1200);

// 4) التحقق الأولي من القاعدة: التحويل مخزن بمبلغيه، والسعر المشتق
//    من المبلغين (عقد §6.5: عند إدخال الثلاثة معاً يُعاد حساب السعر
//    من المبلغين — 1449/10 = 144.9 ين لكل دولار).
const stored1 = await page.evaluate(async () => {
  const { db } = await import('/src/db/database.ts');
  const evs = await db.table('financialEvents').toArray();
  const tr = evs.find((e) => e.type === 'TRANSFER');
  return tr
    ? {
        amount: tr.amount,
        dest: tr.destinationAmount,
        value: tr.exchangeRateValue,
        scale: tr.exchangeRateScale,
      }
    : null;
});
check('الحفظ الأول: تحويل موجود', stored1 !== null);
check(
  'الحفظ الأول: المبلغان 10$ و1,449¥',
  stored1?.amount === 100_000 && stored1?.dest === 14_490_000,
);
check(
  'الحفظ الأول: السعر المشتق 144.9 (1449/10) بمقياس 10',
  stored1?.value === 1_449_000_000_000 && stored1?.scale === 10,
);

// 5) فتح السجل من الرئيسية (زر «عرض الكل» في حركات اليوم — ومنذ 2.26.0
// للرئيسية زر ثانٍ بالاسم نفسه في بطاقة المحافظ، فيُحصر النقر في بطاقته)
// ثم صف التحويل للتعديل.
await page.locator('.main-card', { hasText: 'حركات اليوم' }).getByRole('button', { name: /عرض الكل/ }).click();
await page.waitForTimeout(1000);
await page.locator('.event-row').first().click();
await page.waitForTimeout(1000);

// 6) حقل السعر يعرض القيمة الصحيحة بتقليم الأصفار: 144.9 — لا صيغة
//    علمية (كان القديم يعرض String(...) وقد تخربش) ولا أصفار زائدة.
const rateShown = await page.evaluate(() => {
  const el = document.querySelector('#edit-rate');
  return el instanceof HTMLInputElement ? el.value : null;
});
check('حقل السعر عند التعديل يعرض 144.9 (لا صيغة علمية)', rateShown === '144.9');

// 7) الحفظ دون لمس أي حقل — التعديل البريء.
await page.getByRole('button', { name: 'حفظ', exact: true }).click();
await page.waitForTimeout(1200);

// 8) الحكم النهائي: لا شيء تغيّر — المبلغان والسعر المشتق كما كانا
//    بالضبط (عقد الرحلة: التعديل البريء لا يمس القيم المخزنة).
const stored2 = await page.evaluate(async () => {
  const { db } = await import('/src/db/database.ts');
  const evs = await db.table('financialEvents').toArray();
  const tr = evs.find((e) => e.type === 'TRANSFER');
  return tr
    ? {
        amount: tr.amount,
        dest: tr.destinationAmount,
        value: tr.exchangeRateValue,
        scale: tr.exchangeRateScale,
      }
    : null;
});
check('بعد التعديل البريء: التحويل ما زال موجوداً', stored2 !== null);
check(
  'الحكم النهائي: المبلغان والسعر لم يتغيروا إطلاقاً (10$/1449¥/144.9)',
  stored2?.amount === stored1?.amount &&
    stored2?.dest === stored1?.dest &&
    stored2?.value === stored1?.value &&
    stored2?.scale === stored1?.scale,
);

await browser.close();
console.log(`\n=== النتيجة: ${pass}/${total} ===`);
process.exit(pass === total ? 0 : 1);
