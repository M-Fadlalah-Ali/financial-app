// فحص وظيفي (الموجة 5 — 2.29.0): نطاق المبلغ «من–إلى» في سجل الحركات (د2).
// يبذر حركات بمبالغ معروفة ويثبت على متصفح حقيقي:
//  1) الخانتان في صف المرشحات بأسلوبه، بأسماء للقارئ الشاشة في اللغتين.
//  2) النطاق المغلق من الطرفين، وكل طرف وحده، والتحويل يمّر بمبلغ المصدر
//     أو مبلغ الوجهة.
//  3) الأرقام الهندية تُطبَّع والنص غير الرقمي لا يرشّح ولا يُعلَّم مختاراً.
//  4) النطاق المعكوس يفرّغ السجل مع رسالة «لا حركات».
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = process.env.SHOTS_DIR ?? '/home/z/my-project/logs/qa-wave5';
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
  // زرا «عرض الكل» في الرئيسية: الثاني (بطاقة «حركات اليوم») هو الذي يفتح السجل
  await page.locator('.main-card-view-all').nth(1).click();
  await page.waitForTimeout(600);
};
const fromInput = () => page.locator('.filter-range-input').nth(0);
const toInput = () => page.locator('.filter-range-input').nth(1);
const rowCount = async () => page.locator('.event-row').count();
const setRange = async (from, to) => {
  await fromInput().fill(from);
  await toInput().fill(to);
  await page.waitForTimeout(250);
};

// ---------- البذر ----------
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(800);
await page.evaluate(async () => {
  const onb = await import('/src/services/onboardingService.ts');
  await onb.completeOnboarding({
    currency: { name: 'ريال سعودي', code: 'SAR', symbol: 'ر.س', decimalPlaces: 2 },
    walletName: 'المحفظة الرئيسية',
    initialBalance: 0,
    firstDayOfWeek: 0,
    themeMode: 'light',
  });
  const wal = await import('/src/services/walletService.ts');
  const cur = await import('/src/services/currencyService.ts');
  const usd = await cur.createCurrency({
    name: 'دولار أمريكي', code: 'USD', symbol: '$', decimalPlaces: 2,
  });
  const usdWalletId = await wal.createWallet({
    name: 'دولار نقد', currencyId: usd, initialBalance: 0,
  });
  const ev = await import('/src/services/eventService.ts');
  const today = new Date().toISOString().slice(0, 10);
  for (const [amount, note] of [[50, 'دخل-50'], [500, 'دخل-500'], [5000, 'دخل-5000']]) {
    await ev.createStandardEvent({
      type: 'INCOME', walletId: 1, amountStored: amount * 10_000, date: today, notes: note,
    });
  }
  // تحويل: المصدر 50 ريالاً والوجهة 5000 دولار (rate 1:100) — للتحقق من طرفي التحويل
  const tx = await import('/src/services/transferService.ts');
  await tx.createTransfer({
    sourceWalletId: 1,
    destinationWalletId: usdWalletId,
    amountStored: 50 * 10_000,
    destinationAmountStored: 5000 * 10_000,
    date: today,
    feeEnabled: false,
    notes: 'تحويل-فحص',
  });
});
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(800);
await openLog();

// ---------- 1) الخانتان ----------
const baseline = await rowCount();
check('بلا نطاق: كل الحركات الأربع ظاهرة', baseline === 4, `rows=${baseline}`);
check('خانتا النطاق في صف المرشحات بعد التاريخ', (await page.locator('.filter-cell-range').count()) === 1 &&
  (await page.locator('.filters-row .filter-cell').nth(1).evaluate((el) => el.classList.contains('filter-cell-range'))));
check('التسمية «المبلغ» والقيمتان «من»/«إلى»', (await page.locator('.filter-cell-range .filter-label').innerText()) === 'المبلغ' &&
  (await fromInput().getAttribute('placeholder')) === 'من' && (await toInput().getAttribute('placeholder')) === 'إلى');
check('اسم للقارئ الشاشة يجمع التسمية والطرف', (await fromInput().getAttribute('aria-label')) === 'المبلغ — من' &&
  (await toInput().getAttribute('aria-label')) === 'المبلغ — إلى');
check('بلا قيم: لا علامة «مختارة»', !(await fromInput().evaluate((el) => el.classList.contains('selected'))) &&
  !(await toInput().evaluate((el) => el.classList.contains('selected'))));
const inputBox = await fromInput().boundingBox();
const selectBox = await page.locator('.filter-select').first().boundingBox();
check('خانتا النطاق بارتفاع خانات الجيران نفسه (سطر واحد)', inputBox && selectBox && Math.abs(inputBox.height - selectBox.height) < 1,
  `input=${inputBox?.height}, select=${selectBox?.height}`);
await page.screenshot({ path: `${SHOTS}/range-empty-ar.png` });

// ---------- 2) التصفية ----------
await setRange('100', '1000');
check('100–1000: دخل 500 فقط (الطرفان مغلقان: 50 و5000 خارج)', (await rowCount()) === 1, `rows=${await rowCount()}`);
check('الخانتان معلَّمتان مختارتين', (await fromInput().evaluate((el) => el.classList.contains('selected'))) &&
  (await toInput().evaluate((el) => el.classList.contains('selected'))));
await page.screenshot({ path: `${SHOTS}/range-100-1000-ar.png` });

await setRange('100', '');
// التحويل يمّر أيضاً: مبلغ وجهته 5000 ≥ 100
check('«من 100» وحدها: 500 و5000 والتحويل (وجهته 5000)', (await rowCount()) === 3, `rows=${await rowCount()}`);
check('«إلى» الفارغة غير معلَّمة', !(await toInput().evaluate((el) => el.classList.contains('selected'))));

await setRange('', '100');
check('«إلى 100» وحدها: 50 والتحويل (مبلغ مصدره 50)', (await rowCount()) === 2, `rows=${await rowCount()}`);

await setRange('4000', '6000');
check('4000–6000: 5000 والتحويل يمّر بمبلغ وجهته 5000', (await rowCount()) === 2, `rows=${await rowCount()}`);

await setRange('500', '500');
check('500–500: دخل 500 وحده (التحويل طرفاه 50 و5000)', (await rowCount()) === 1, `rows=${await rowCount()}`);

await setRange('1000', '5000');
check('1000–5000: 5000 والتحويل (مصدره 50 خارجاً ووجهته 5000 داخلة)', (await rowCount()) === 2, `rows=${await rowCount()}`);

// ---------- 3) الأرقام الهندية والنص غير الرقمي ----------
await fromInput().fill('٥٠٠');
await toInput().fill('٥٠٠');
await page.waitForTimeout(250);
check('الأرقام الهندية تُطبَّع لاتينية في الخانتين', (await fromInput().inputValue()) === '500' && (await toInput().inputValue()) === '500',
  `${await fromInput().inputValue()} / ${await toInput().inputValue()}`);
check('«٥٠٠–٥٠٠» ترشّح مثل 500–500', (await rowCount()) === 1, `rows=${await rowCount()}`);

await fromInput().fill('1000');
await toInput().fill('');
await page.waitForTimeout(200);
check('الفاصلة تضاف آلياً: 1,000', (await fromInput().inputValue()) === '1,000', await fromInput().inputValue());

await fromInput().fill('abc');
await toInput().fill('');
await page.waitForTimeout(250);
check('نص غير رقمي يُمسح من الخانة (سياسة حقل المبلغ نفسها)', (await fromInput().inputValue()) === '' && (await rowCount()) === 4,
  `value="${await fromInput().inputValue()}", rows=${await rowCount()}`);

// ---------- 4) النطاق المعكوس ----------
await setRange('1000', '100');
check('النطاق المعكوس (من أكبر إلى) لا حركات', (await rowCount()) === 0 && (await page.locator('.event-empty').isVisible()), `rows=${await rowCount()}`);
await setRange('', '');
check('التفريغ يعيد الكل', (await rowCount()) === 4, `rows=${await rowCount()}`);

// ---------- 5) الإنجليزية ----------
await setLang('en');
await openLog();
check('الإنجليزية: التسمية والقيمتان', (await page.locator('.filter-cell-range .filter-label').innerText()) === 'Amount' &&
  (await fromInput().getAttribute('placeholder')) === 'From' && (await toInput().getAttribute('placeholder')) === 'To');
await setRange('100', '1000');
check('الإنجليزية: التصفية تعمل', (await rowCount()) === 1, `rows=${await rowCount()}`);
await page.screenshot({ path: `${SHOTS}/range-100-1000-en.png` });
await setLang('ar');

console.log(`\n${pass}/${total} فحوص ناجحة`);
await browser.close();
process.exit(pass === total ? 0 : 1);
