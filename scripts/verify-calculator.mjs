// فحص وظيفي (الموجة 5 — 2.29.0، ومحدَّث في 2.30.0): الحاسبة في حقل
// المبلغ. يفتح نافذة الحركة على متصفح حقيقي ويثبت:
//  1) زر الحاسبة بجوار زر المسح عند الطرف المقابل لبداية النص، بلا تراكب،
//     وحشوة الحقل تتسع للزرين، في اللغتين.
//  2) الكتابة بالأزرار تعرض ناتجاً حياً. 2.30.0: «=» يُظهر الناتج فقط
//     ويُبقي اللوحة مفتوحة (العملية «12×3=» والناتج يكبر) والحقل لا
//     يتغير، وزر «إدراج الناتج في المبلغ» وحده يكتب الناتج في الحقل
//     بتنسيق الكتابة اليدوية (فواصل الآلاف) ويغلق اللوحة. والمتابعة بعد
//     «=»: رقم يبدأ عملية جديدة وعملية تكمل من الناتج.
//  3) قواعد الإدخال: الحذف، المسح، القسمة على صفر، والناتج السالب يظهر
//     ولا يُدرج (زر الإدراج معطَّل).
//  4) لوحة المفاتيح الفعلية: الكتابة، وEnter يُظهر الناتج ثم يؤكده
//     بالإدراج في الضغطة الثانية.
//  5) الإغلاق بـ× وEscape يغلق الحاسبة وحدها وتبقى نافذة الحركة.
//  6) حقل سعر الصرف يكتب الناتج بتنسيق المبالغ الموحّد (فواصل الآلاف) منذ
//     2.37.0، والتحذير الحي لسقف التخزين يصحّ فوق الحد نفسه فقط.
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
const insertBtn = () => page.locator('.calc-insert');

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
check('زر الإدراج تحت الشبكة بعرضها ومعطَّل بلا ناتج',
  (await insertBtn().innerText()) === 'إدراج الناتج في المبلغ' && (await insertBtn().isDisabled()) &&
    (await insertBtn().boundingBox()).width >= (await page.locator('.calc-grid').boundingBox()).width - 1,
  await insertBtn().innerText());
check('الإدخال الفارغ: العملية 0 ولا ناتج وزر «=» معطَّل',
  (await exprText()) === '0' && (await resultText()).includes('—') && (await key('=').isDisabled()));
await press(['1', '2', '*', '3']);
check('ناتج حي: 12×3 ← 36', (await exprText()) === '12×3' && (await resultText()) === '= 36',
  `${await exprText()} | ${await resultText()}`);
await page.screenshot({ path: `${SHOTS}/calc-ar.png` });
// 2.31.0: عمود العمليات عند اليمين في العربية كما في الإنجليزية،
// والصفوف 7-8-9 / 4-5-6 / 1-2-3 / C-0-. كما تُرى من اليسار إلى اليمين
{
  const cols = await page.locator('.calc-key').evaluateAll((els) => {
    const pts = els.map((e) => {
      const r = e.getBoundingClientRect();
      return { k: e.dataset.key, x: r.x, right: r.x + r.width };
    });
    const byKey = Object.fromEntries(pts.map((p) => [p.k, p]));
    const rowOf = (k) => Math.round(byKey[k].x);
    const col = (ks) => ks.map(rowOf);
    return {
      ops: ['/', '*', '-', '+', '='].map((k) => ({ x: byKey[k].x, right: byKey[k].right })),
      rows: [col(['7', '8', '9']), col(['4', '5', '6']), col(['1', '2', '3']), col(['C', '0', '.'])],
    };
  });
  const gridRight = (await page.locator('.calc-grid').boundingBox()).x + (await page.locator('.calc-grid').boundingBox()).width;
  // عمود واحد متطابق القاعدة، ويمينه عند حد الشبكة الأيمن
  const opsSameCol = cols.ops.every((o) => Math.abs(o.x - cols.ops[0].x) < 1);
  const opsLastCol = opsSameCol && cols.ops.every((o) => Math.abs(o.right - gridRight) < 2);
  const ordered = cols.rows.every((r) => r[0] < r[1] && r[1] < r[2]);
  check('2.31.0: عمود العمليات (÷ × − + =) عند أقصى اليمين في العربية',
    opsLastCol,
    `عمود العمليات: x=${Math.round(cols.ops[0].x)}, right=${Math.round(cols.ops[0].right)} | حد الشبكة ${Math.round(gridRight)}`);
  check('2.31.0: الصفوف 7-8-9 ثم 4-5-6 ثم 1-2-3 ثم C-0-. من اليسار إلى اليمين',
    ordered,
    cols.rows.map((r) => r.map((x) => Math.round(x)).join(' < ')).join(' | '));
  await page.screenshot({ path: `${SHOTS}/calc-ar-layout.png` });
}
const fontSize = (sel) => page.locator(sel).evaluate((el) => getComputedStyle(el).fontSize);
const liveExpr = await fontSize('.calc-expr');
const liveResult = await fontSize('.calc-result');
await key('=').click();
await page.waitForTimeout(300);
check('«=» يُظهر الناتج ويُبقي اللوحة: العملية 12×3= والناتج 36 والحقل بلا تغيير',
  (await exprText()) === '12×3=' && (await resultText()) === '= 36' && (await calcCount()) === 1 &&
    (await amountInput().inputValue()) === '' && (await page.locator('.calc-display-evaluated').count()) === 1,
  `${await exprText()} | ${await resultText()} | panels=${await calcCount()} | value=${await amountInput().inputValue()}`);
await page.screenshot({ path: `${SHOTS}/calc-ar-evaluated.png` });
check('بعد «=» يكبر الناتج (18px) وتصغر العملية (14px)، وقبلهما العكس',
  (await fontSize('.calc-expr')) === '14px' && (await fontSize('.calc-result')) === '18px' &&
    liveExpr === '18px' && liveResult === '14px',
  `بعد =: expr ${await fontSize('.calc-expr')}, result ${await fontSize('.calc-result')} | قبله: expr ${liveExpr}, result ${liveResult}`);
await insertBtn().click();
await page.waitForTimeout(300);
check('زر «إدراج الناتج في المبلغ» يكتب 36 في الحقل ويغلق اللوحة',
  (await amountInput().inputValue()) === '36' && (await calcCount()) === 0,
  `value=${await amountInput().inputValue()}, panels=${await calcCount()}`);

await openCalc();
check('كل فتح يبدأ بحاسبة فارغة', (await exprText()) === '0');
await press(['1', '0', '0', '0', '+', '5', '%']);
check('النسبة بعد الجمع: 1000+5% ← 1050', (await resultText()) === '= 1050', await resultText());
await key('=').click();
await page.waitForTimeout(200);
await insertBtn().click();
await page.waitForTimeout(200);
check('الناتج يُكتب بفواصل الآلاف: 1,050 ويحل محل القيمة السابقة', (await amountInput().inputValue()) === '1,050',
  await amountInput().inputValue());

await openCalc();
await press(['1', '0', '/', '4']);
await key('=').click();
await page.waitForTimeout(200);
await insertBtn().click();
await page.waitForTimeout(200);
check('الكسور العشرية: 10÷4 ← 2.5', (await amountInput().inputValue()) === '2.5', await amountInput().inputValue());

// المتابعة بعد «=» بلا إدراج
await openCalc();
await press(['1', '2', '*', '4']);
await key('=').click();
await press(['+', '3']);
check('بعد «=»: عملية تكمل من الناتج (12×4= ثم +3 ← 48+3 ناتجه 51)',
  (await exprText()) === '48+3' && (await resultText()) === '= 51' && (await page.locator('.calc-display-evaluated').count()) === 0,
  `${await exprText()} | ${await resultText()}`);
await key('C').click();
await press(['1', '2', '*', '4']);
await key('=').click();
await press(['7']);
check('بعد «=»: رقم يبدأ عملية جديدة (12×4= ثم 7 ← 7)',
  (await exprText()) === '7' && (await resultText()) === '= 7' && (await page.locator('.calc-display-evaluated').count()) === 0,
  `${await exprText()} | ${await resultText()}`);
// بلا إدراج: نغلق بالحذف الكامل ثم Escape، والحقل لا يتغير
await key('C').click();
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
check('الإغلاق بعد «=» والمتابعة بلا إدراج لا يغيّر الحقل',
  (await calcCount()) === 0 && (await amountInput().inputValue()) === '2.5', await amountInput().inputValue());

// ---------- 3) قواعد الإدخال ----------
await openCalc();
await press(['1', '2', '3']);
await page.locator('.calc-backspace').click();
check('حذف آخر إدخال: 123 ← 12', (await exprText()) === '12', await exprText());
await key('C').click();
check('المسح: التعبير 0 وزر الحذف معطَّل', (await exprText()) === '0' && (await page.locator('.calc-backspace').isDisabled()));
await press(['5', '/', '0']);
check('القسمة على صفر: لا ناتج وزر «=» وزر الإدراج معطَّلان',
  (await resultText()).includes('—') && (await key('=').isDisabled()) && (await insertBtn().isDisabled()), await resultText());
await key('C').click();
await press(['5', '-', '1', '0']);
check('الناتج السالب يظهر (5−10 ← -5) وزر الإدراج معطَّل و«=» يعمل',
  (await resultText()) === '= -5' && (await insertBtn().isDisabled()) && !(await key('=').isDisabled()), await resultText());
await key('=').click();
await insertBtn().click({ force: true }).catch(() => {});
await page.waitForTimeout(200);
check('الناتج السالب يُقيَّم ولا يُدرج: اللوحة مفتوحة والحقل بلا تغيير',
  (await calcCount()) === 1 && (await amountInput().inputValue()) === '2.5', `panels=${await calcCount()}, value=${await amountInput().inputValue()}`);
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
check('لوحة المفاتيح: 2+2 ثم Enter تُظهر الناتج 4 بلا إدراج',
  (await exprText()) === '2+2=' && (await resultText()) === '= 4' && (await calcCount()) === 1 &&
    (await amountInput().inputValue()) === '2.5',
  `${await exprText()} | ${await resultText()} | value=${await amountInput().inputValue()}`);
await page.keyboard.press('Enter');
await page.waitForTimeout(200);
check('Enter الثانية بعد الناتج تدرج 4 وتغلق اللوحة',
  (await amountInput().inputValue()) === '4' && (await calcCount()) === 0,
  await amountInput().inputValue());
await openCalc();
await page.keyboard.type('8*8');
await page.keyboard.press('=');
await page.waitForTimeout(200);
check('مفتاح = في لوحة المفاتيح يعمل عمل الزر: يُظهر الناتج 64 بلا إدراج',
  (await exprText()) === '8×8=' && (await resultText()) === '= 64' && (await calcCount()) === 1,
  `${await exprText()} | ${await resultText()}`);
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
check('الإغلاق بعد «=» بلا إدراج لا يغيّر الحقل',
  (await amountInput().inputValue()) === '4' && (await calcCount()) === 0, await amountInput().inputValue());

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

// ---------- 6) حقل سعر الصرف والتحذير الحي (2.37.0 — تنسيق موحّد) ----------
{
  const unified = await page.evaluate(async () => {
    const f = await import('/src/app/utils/amountInput.ts');
    return {
      amount: f.formatAmountInput('1500.5'),
      over: f.exceedsSafeStorageLimit('900,719,925,474.0992'),
      ok: f.exceedsSafeStorageLimit('1,500'),
    };
  });
  check('حقل سعر الصرف يكتب الناتج بتنسيق المبلغ الموحّد: 1,500.5، والتحذير الحي يصحّ فوق سقف التخزين فقط',
    unified.amount === '1,500.5' && unified.over === true && unified.ok === false, JSON.stringify(unified));
}

// ---------- 7) الإنجليزية ----------
await setLang('en');
await openTx();
await openCalc();
check('الإنجليزية: عنوان اللوحة Calculator', (await calcModal().locator('.modal-title').innerText()) === 'Calculator');
check('الإنجليزية: أسماء الأزرار', (await key('*').getAttribute('aria-label')) === 'Multiply' &&
  (await key('=').getAttribute('aria-label')) === 'Equals' && (await insertBtn().innerText()) === 'Insert the result into the amount');
await press(['2', '5', '0', '*', '4']);
check('الإنجليزية: الناتج 1000 يظهر حياً', (await resultText()) === '= 1000', await resultText());
{
  // 2.31.0: التخطيط نفسه في الإنجليزية (بلا انعكاس في العربية؛ والإنجليزية لم تنعكس أصلاً)
  const ltr = await page.locator('.calc-grid').evaluate((el) => getComputedStyle(el).direction);
  const opsRight = await page.locator('.calc-key[data-key="+"]').boundingBox();
  const gridRight = (await page.locator('.calc-grid').boundingBox()).x + (await page.locator('.calc-grid').boundingBox()).width;
  check('2.31.0: الإنجليزية بلا تغيير — اتجاه الشبكة ltr وعمود العمليات عند اليمين',
    ltr === 'ltr' && Math.abs(opsRight.x + opsRight.width - gridRight) < 2,
    `dir=${ltr}, +.right=${Math.round(opsRight.x + opsRight.width)}, grid.right=${Math.round(gridRight)}`);
}
await page.screenshot({ path: `${SHOTS}/calc-en.png` });
await key('=').click();
await page.waitForTimeout(200);
check('الإنجليزية: «=» يُظهر الناتج ويُبقي اللوحة', (await exprText()) === '250×4=' && (await calcCount()) === 1, await exprText());
await insertBtn().click();
await page.waitForTimeout(200);
check('الإنجليزية: الإدراج في الحقل', (await amountInput().inputValue()) === '1,000', await amountInput().inputValue());
await page.keyboard.press('Escape');

// ---------- 8) شاشة صغيرة: اللوحة بزرها الجديد تتسع ----------
await setLang('ar');
await page.setViewportSize({ width: 360, height: 640 });
await openTx();
await openCalc();
await press(['1', '2', '3', '4', '5', '6', '*', '7', '8', '9']);
{
  const modalBox = await calcModal().locator('.modal').boundingBox();
  const insertBox = await insertBtn().boundingBox();
  const hintBox = await page.locator('.calc-hint').boundingBox();
  check('شاشة 360×640: زر الإدراج ظاهر كاملاً داخل اللوحة ولم يخرج عن الشاشة',
    insertBox.y >= modalBox.y && insertBox.y + insertBox.height <= modalBox.y + modalBox.height + 1 &&
      insertBox.y + insertBox.height <= 640,
    `modal ${Math.round(modalBox.height)}px (${Math.round(modalBox.y)}–${Math.round(modalBox.y + modalBox.height)}), insert ${Math.round(insertBox.y)}–${Math.round(insertBox.y + insertBox.height)}, hint bottom ${Math.round(hintBox.y + hintBox.height)}`);
  check('شاشة 360×640: التلميح يُقرأ داخل اللوحة (تمرير اللوحة يبلغ آخره)',
    hintBox.height > 0 && modalBox.height <= 640 * 0.9 + 1,
    `modal ${Math.round(modalBox.height)}px, hint ${Math.round(hintBox.height)}px`);
}
await page.screenshot({ path: `${SHOTS}/calc-ar-small.png` });
await page.keyboard.press('Escape');

console.log(`\n${pass}/${pass + (total - pass)} فحوص ناجحة`);
await browser.close();
process.exit(pass === total ? 0 : 1);
