// فحص وظيفي (الموجة 5 — 2.29.0): الحاسبة في حقل المبلغ. يفتح نافذة الحركة
// على متصفح حقيقي ويثبت:
//  1) زر الحاسبة بجوار زر المسح عند الطرف المقابل لبداية النص، بلا تراكب،
//     وحشوة الحقل تتسع للزرين، في اللغتين.
//  2) الكتابة بالأزرار تعرض ناتجاً حياً، و«=» يكتب الناتج في الحقل
//     بتنسيق الكتابة اليدوية (فواصل الآلاف) ويغلق اللوحة.
//  3) قواعد الإدخال: الحذف، المسح، القسمة على صفر، والناتج السالب لا يُدرج.
//  4) لوحة المفاتيح الفعلية: الكتابة وEnter.
//  5) الإغلاق بـ× وEscape يغلق الحاسبة وحدها وتبقى نافذة الحركة.
//  6) حقل سعر الصرف (plain) يكتب الناتج بلا فواصل آلاف (دالة التنسيق نفسها
//     التي يستعملها الحقل).
//  7) الأسماء في الإنجليزية للقارئ الشاشة والعنوان.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = process.env.SHOTS_DIR ?? '/home/z/my-project/logs/qa-calc';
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

const openTx = async () => {
  await page.locator('.bar-add').click();
  await page.waitForTimeout(500);
};

const amountInput = () => page.locator('.amount-field input').first();
const calcModal = () => page.locator('.modal-overlay').last();
const key = (k) => page.locator(`.calc-key[data-key="${k}"]`);
const press = async (keys) => {
  for (const k of keys) await key(k).click();
};
const exprText = () => page.locator('.calc-expr').innerText();
const resultText = () => page.locator('.calc-result').innerText();
const openCalc = async () => {
  await page.locator('.amount-field .amount-calc').first().click();
  await page.locator('.calc-grid').waitFor();
};
const calcCount = () => page.locator('.calc-grid').count();

// ---------- البذر ----------
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(800);
await page.evaluate(async () => {
  const onb = await import('/src/services/onboardingService.ts');
  await onb.completeOnboarding({
    currency: { name: 'ريال سعودي', code: 'SAR', symbol: 'ر.س', decimalPlaces: 2 },
    walletName: 'المحفظة الرئيسية',
    initialBalance: 500,
    firstDayOfWeek: 0,
    themeMode: 'light',
  });
});
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(800);

// ---------- 1) موضع الزرين وحشوة الحقل ----------
const geometry = async (lang) => {
  await setLang(lang);
  await openTx();
  const input = await amountInput().boundingBox();
  const clear = await page.locator('.amount-field .amount-clear').first().boundingBox();
  const calc = await page.locator('.amount-field .amount-calc').first().boundingBox();
  const padEnd = await amountInput().evaluate((el) => {
    const cs = getComputedStyle(el);
    return document.documentElement.dir === 'rtl' ? cs.paddingLeft : cs.paddingRight;
  });
  const aria = await page.locator('.amount-field .amount-calc').first().getAttribute('aria-label');
  return { input, clear, calc, padEnd, aria };
};
{
  const g = await geometry('ar');
  const ok = g.input && g.clear && g.calc &&
    Math.abs(g.clear.x - g.input.x - 2) < 4 &&
    Math.abs(g.calc.x - g.input.x - 46) < 4 &&
    g.calc.x >= g.clear.x + g.clear.width - 1 &&
    Math.abs(g.calc.width - 44) < 1 && Math.abs(g.calc.height - 44) < 1 &&
    g.padEnd === '92px';
  check('العربية: المسح أقصى اليسار والحاسبة بجانبه بلا تراكب وحشوة 92', ok === true,
    `clear.x=${g.clear?.x}, calc.x=${g.calc?.x}, calc=${g.calc?.width}×${g.calc?.height}, pad=${g.padEnd}`);
  check('العربية: اسم زر الحاسبة للقارئ الشاشة', g.aria === 'افتح الحاسبة', `${g.aria}`);
  await page.keyboard.press('Escape');
}
{
  const g = await geometry('en');
  const inputRight = g.input.x + g.input.width;
  const ok = g.input && g.clear && g.calc &&
    Math.abs(inputRight - g.clear.x - g.clear.width - 2) < 4 &&
    Math.abs(inputRight - g.calc.x - g.calc.width - 46) < 4 &&
    g.calc.x + g.calc.width <= g.clear.x + 1 &&
    g.padEnd === '92px';
  check('الإنجليزية: الزران في الطرف الأيمن والحاسبة بجانب المسح بلا تراكب', ok === true,
    `clear.x=${g.clear?.x}, calc.x=${g.calc?.x}, input.right=${g.input ? inputRight : '?'}, pad=${g.padEnd}`);
  check('الإنجليزية: اسم زر الحاسبة', g.aria === 'Open calculator', `${g.aria}`);
  await page.keyboard.press('Escape');
  await setLang('ar');
}

// ---------- 2) حساب وإدراج ----------
await openTx();
await openCalc();
check('اللوحة تفتح فوق نافذة الحركة بعنوان «الحاسبة»', (await calcModal().locator('.modal-title').innerText()) === 'الحاسبة');
check('عشرون زراً', (await page.locator('.calc-key').count()) === 20);
check('الإدخال الفارغ: العملية 0 ولا ناتج وزر «=» معطَّل',
  (await exprText()) === '0' && (await resultText()).includes('—') && (await key('=').isDisabled()));
await press(['1', '2', '*', '3']);
check('ناتج حي: 12×3 ← 36', (await exprText()) === '12×3' && (await resultText()) === '= 36',
  `${await exprText()} | ${await resultText()}`);
await page.screenshot({ path: `${SHOTS}/calc-ar.png` });
await key('=').click();
await page.waitForTimeout(300);
check('«=» يكتب 36 في الحقل ويغلق اللوحة', (await amountInput().inputValue()) === '36' && (await calcCount()) === 0,
  `value=${await amountInput().inputValue()}, panels=${await calcCount()}`);

await openCalc();
check('كل فتح يبدأ بحاسبة فارغة', (await exprText()) === '0');
await press(['1', '0', '0', '0', '+', '5', '%']);
check('النسبة بعد الجمع: 1000+5% ← 1050', (await resultText()) === '= 1050', await resultText());
await key('=').click();
await page.waitForTimeout(200);
check('الناتج يُكتب بفواصل الآلاف: 1,050 ويحل محل القيمة السابقة', (await amountInput().inputValue()) === '1,050',
  await amountInput().inputValue());

await openCalc();
await press(['1', '0', '/', '4']);
await key('=').click();
await page.waitForTimeout(200);
check('الكسور العشرية: 10÷4 ← 2.5', (await amountInput().inputValue()) === '2.5', await amountInput().inputValue());

// ---------- 3) قواعد الإدخال ----------
await openCalc();
await press(['1', '2', '3']);
await page.locator('.calc-backspace').click();
check('حذف آخر إدخال: 123 ← 12', (await exprText()) === '12', await exprText());
await key('C').click();
check('المسح: التعبير 0 وزر الحذف معطَّل', (await exprText()) === '0' && (await page.locator('.calc-backspace').isDisabled()));
await press(['5', '/', '0']);
check('القسمة على صفر: لا ناتج وزر «=» معطَّل', (await resultText()).includes('—') && (await key('=').isDisabled()), await resultText());
await key('C').click();
await press(['5', '-', '1', '0']);
check('الناتج السالب يظهر (5−10 ← -5) ولا يُدرج', (await resultText()) === '= -5' && (await key('=').isDisabled()), await resultText());
await key('C').click();
await press(['5', '+', '+']);
check('عمليتان متتاليتان: الثانية تحل محل الأولى', (await exprText()) === '5+', await exprText());
await key('C').click();
await press(['(', '2', '+', '3', ')', '*', '4']);
check('الأقواس: (2+3)×4 ← 20', (await resultText()) === '= 20', await resultText());
await key('C').click();

// ---------- 4) لوحة المفاتيح الفعلية ----------
await page.keyboard.type('2+2');
await page.keyboard.press('Enter');
await page.waitForTimeout(200);
check('لوحة المفاتيح: 2+2 ثم Enter تكتب 4', (await amountInput().inputValue()) === '4' && (await calcCount()) === 0,
  await amountInput().inputValue());

// ---------- 5) الإغلاق ----------
await openCalc();
await calcModal().locator('.modal-close').click();
await page.waitForTimeout(200);
check('زر × يغلق الحاسبة وتبقى نافذة الحركة', (await calcCount()) === 0 && (await amountInput().isVisible()));
await openCalc();
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
check('Escape يغلق الحاسبة أولاً وتبقى نافذة الحركة', (await calcCount()) === 0 && (await amountInput().isVisible()));
check('الإغلاق بلا إدراج لا يغيّر الحقل', (await amountInput().inputValue()) === '4', await amountInput().inputValue());
// نافذة التطبيق لا تُغلق بـEscape أصلاً (طرقها: × والطبقة الخلفية وزر الرجوع)
// فلا نطلب منها ذلك هنا؛ نثبت أن الطبقة الخلفية للحاسبة تغلقها وحدها.
await openCalc();
await calcModal().locator('.modal').click({ position: { x: 5, y: 5 } }).catch(() => {});
const gridBox = await page.locator('.calc-grid').boundingBox();
await page.mouse.click(5, gridBox.y + gridBox.height + 2); // داخل الطبقة، خارج الصندوق
await page.waitForTimeout(200);
check('الضغط خارج اللوحة يغلق الحاسبة وتبقى نافذة الحركة', (await calcCount()) === 0 && (await amountInput().isVisible()));
await page.locator('.modal-close').first().click();
await page.waitForTimeout(300);
check('زر × يغلق نافذة الحركة بعدها', (await amountInput().count()) === 0);

// ---------- 6) حقل سعر الصرف (plain) ----------
{
  const plain = await page.evaluate(async () => {
    const f = await import('/src/app/utils/amountInput.ts');
    return { plain: f.formatPlainInput(String(1500.5)), amount: f.formatAmountInput(String(1500.5)) };
  });
  check('حقل سعر الصرف يكتب الناتج بلا فواصل: 1500.5 (والحقل العادي 1,500.5)',
    plain.plain === '1500.5' && plain.amount === '1,500.5', JSON.stringify(plain));
}

// ---------- 7) الإنجليزية ----------
await setLang('en');
await openTx();
await openCalc();
check('الإنجليزية: عنوان اللوحة Calculator', (await calcModal().locator('.modal-title').innerText()) === 'Calculator');
check('الإنجليزية: أسماء الأزرار', (await key('*').getAttribute('aria-label')) === 'Multiply' &&
  (await key('=').getAttribute('aria-label')) === 'Insert the result into the amount');
await press(['2', '5', '0', '*', '4']);
check('الإنجليزية: الناتج 1000 يُكتب 1,000', (await resultText()) === '= 1000', await resultText());
await page.screenshot({ path: `${SHOTS}/calc-en.png` });
await key('=').click();
await page.waitForTimeout(200);
check('الإنجليزية: الإدراج في الحقل', (await amountInput().inputValue()) === '1,000', await amountInput().inputValue());
await page.keyboard.press('Escape');

console.log(`\n${pass}/${pass + (total - pass)} فحوص ناجحة`);
await browser.close();
process.exit(pass === total ? 0 : 1);
