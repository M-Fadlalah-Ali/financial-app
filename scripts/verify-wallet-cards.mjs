// فحص برمجي لبطاقات المحافظ في الشاشة الرئيسية (الموجة 3 — 2.26.0) على
// متصفح حقيقي.
//
// التشغيل (بعد npm run dev):
//   NODE_PATH=$(npm root -g) node scripts/verify-wallet-cards.mjs
//
// يثبّت ما لا يُثبت في بيئة node: هندسة الشبكة على الشاشة (ثلاثة في
// السطر، صفّان، سقف الست، تساوي الأعمدة)، والأسطر الثلاثة كما تُرى،
// واتجاه ترتيب البطاقات في اللغتين، وفتح «عرض الكل» لنظرة المحافظ بكل
// المحافظ ومجاميعها، وعدم القصّ على شاشة 320px، واتباع الوضع الليلي،
// وغياب الزر حين لا محافظ نشطة.
//
// قاعدة العدّ: يُحتسب الفحص ناجحاً إذا كانت نتيجته true حصراً — النص
// التفصيلي للعرض فقط، فلا يمرّ فحص لم يتحقق شرطه لمجرد أن تفصيله غير فارغ.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.APP_URL ?? 'http://localhost:5173';
const QA_DIR = process.env.QA_DIR ?? ''; // اختياري: مجلد لقطات فحص
if (QA_DIR) mkdirSync(QA_DIR, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
});
const page = await context.newPage();
page.setDefaultTimeout(12_000);

let pass = 0;
let total = 0;
/** ok شرط ناجح إذا كان true حصراً؛ detail نص يُطبع للتوثيق فقط. */
const check = (k, ok, detail = '') => {
  total++;
  if (ok === true) pass++;
  console.log(`${ok === true ? 'PASS' : 'FAIL'} | ${k}${detail ? `: ${detail}` : ''}`);
};
const text = async (selector) =>
  (await page.locator(selector).first().textContent())?.trim() ?? '';
const goHome = async () => {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(700);
};

/** البطاقات كما تُرى على الشاشة: الموضع والأسطر الثلاثة. */
const readTiles = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('.main-wallet-card')].map((el) => {
      const r = el.getBoundingClientRect();
      const line = (cls) => {
        const e = el.querySelector(cls);
        const b = e.getBoundingClientRect();
        return {
          text: e.textContent,
          x: b.x,
          right: b.right,
          sw: e.scrollWidth,
          cw: e.clientWidth,
        };
      };
      return {
        x: r.x,
        y: r.y,
        w: r.width,
        right: r.right,
        title: el.title,
        lines: el.children.length,
        align: getComputedStyle(el).textAlign,
        bg: getComputedStyle(el).backgroundColor,
        fg: getComputedStyle(el.querySelector('.main-wallet-line-amount')).color,
        name: line('.main-wallet-line-name'),
        amount: line('.main-wallet-line-amount'),
        currency: line('.main-wallet-line-currency'),
      };
    }),
  );

/**
 * الرصيد كما تراه العين: موضع كل حرف (Range) يُرتَّب سطراً سطراً، وفي
 * السطر من اليسار إلى اليمين. سطر الأرقام سليم إذا كان مقروءاً بهذا
 * الترتيب هو نفسه نص الرصيد: الآلاف في أقصى اليسار والآحاد في أقصى
 * اليمين، كما في كل شاشة (تصحيح 2.29.0 — كانت قطع الآلاف والآحاد
 * صناديق مستقلة تُرتَّب يميناً فيساراً في العربية).
 */
const readVisualAmounts = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('.main-wallet-card')].map((card) => {
      const el = card.querySelector('.main-wallet-line-amount');
      const chars = [];
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const str = node.textContent;
        for (let i = 0; i < str.length; i++) {
          const range = document.createRange();
          range.setStart(node, i);
          range.setEnd(node, i + 1);
          const r = range.getBoundingClientRect();
          chars.push({ ch: str[i], x: r.x, y: r.y });
        }
      }
      const lines = [];
      for (const c of [...chars].sort((a, b) => a.y - b.y || a.x - b.x)) {
        const line = lines.find((l) => Math.abs(l.y - c.y) < 4);
        if (line) line.chars.push(c);
        else lines.push({ y: c.y, chars: [c] });
      }
      return {
        logical: el.textContent,
        lines: lines.map((l) => l.chars.sort((a, b) => a.x - b.x).map((c) => c.ch).join('')),
      };
    }),
  );
const digitsOrdered = (list) =>
  list.length > 0 &&
  list.every((t) => t.lines.join('') === t.logical && t.lines.every((l) => l.length > 0));
const describeAmounts = (list) => list.map((t) => `${t.logical} ← ${t.lines.join('⏎')}`).join(' | ');

// ---------- البذر: أربع عملات ومحافظ ثماني ----------
const WALLET_NAMES = [
  'المحفظة الرئيسية', // ١ — من التهيئة
  'نقد', // ٢
  'بنك', // ٣
  'محفظة طويلة جداً لا تتسع لها البطاقة على الشاشة الضيقة', // ٤
  'دولار نقد', // ٥
  'مدخرات', // ٦
  'محفظة سابعة', // ٧ — خلف السقف
  'محفظة ثامنة', // ٨ — خلف السقف
];
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(800);
// 2.31.0: الفحص يزرع لغته بنفسه — لا يفترض قاعدة عربية تتركها فحوص
// أخرى (فحص لغة الجهاز يقلب القاعدة إنجليزية أثناء عمله).
await page.evaluate(async () => {
  const s = await import('/src/services/settingsService.ts');
  await s.setLanguage('ar');
});
const seeded = await page.evaluate(async (names) => {
  const onb = await import('/src/services/onboardingService.ts');
  // الرصيد البدئي بوحدات العرض كما يكتبه المستخدم: 500 = ٥٠٠٫٠٠.
  const main = await onb.completeOnboarding({
    currency: { name: 'ريال سعودي', code: 'SAR', symbol: 'ر.س', decimalPlaces: 2 },
    walletName: names[0],
    initialBalance: 500,
    firstDayOfWeek: 0,
    themeMode: 'light',
  });
  const cur = await import('/src/services/currencyService.ts');
  const currencies = await cur.listCurrencies();
  const sar = currencies.find((c) => c.code === 'SAR').id;
  const usd = await cur.createCurrency({ name: 'دولار أمريكي', code: 'USD', symbol: '$', decimalPlaces: 2 });
  const jpy = await cur.createCurrency({ name: 'ين ياباني', code: 'JPY', symbol: '¥', decimalPlaces: 0 });
  const kwd = await cur.createCurrency({ name: 'دينار كويتي', code: 'KWD', symbol: 'د.ك', decimalPlaces: 3 });
  const w = await import('/src/services/walletService.ts');
  const made = [main];
  made.push(await w.createWallet({ name: names[1], currencyId: sar, initialBalance: 1250.5 }));
  made.push(await w.createWallet({ name: names[2], currencyId: sar, initialBalance: 12345678.9 }));
  made.push(await w.createWallet({ name: names[3], currencyId: usd, initialBalance: 42 }));
  made.push(await w.createWallet({ name: names[4], currencyId: usd, initialBalance: 1234.56 }));
  // عملة بثلاث منازل: أعرض مجموعة في الرصيد («١,» + «٢٣٤.٥٦٧»)
  made.push(await w.createWallet({ name: names[5], currencyId: kwd, initialBalance: 1234.567 }));
  made.push(await w.createWallet({ name: names[6], currencyId: sar, initialBalance: 7 }));
  made.push(await w.createWallet({ name: names[7], currencyId: jpy, initialBalance: 0 }));
  return made.length;
}, WALLET_NAMES);
check('بُذرت ثماني محافظ في أربع عملات', seeded === 8, `${seeded}`);
await goHome();
const arDigits = await readVisualAmounts();
check(
  'العربية: أرقام الرصيد بترتيبها المعتمد — الآلاف يساراً والآحاد يميناً كما في بقية الشاشات',
  digitsOrdered(arDigits),
  describeAmounts(arDigits),
);
check(
  'العربية: رصيد فيه فاصلة آلاف يبدأ من اليسار بأول رقم منطقي فيه',
  arDigits.filter((t) => t.logical.includes(',')).every((t) => t.lines[0][0] === t.logical[0]),
  describeAmounts(arDigits.filter((t) => t.logical.includes(','))),
);

// الأرقام المتوقعة مكتوبة هنا بمعزل عن شيفرته — لا تُستخدم دوال التطبيق.
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const ar = (n, dp) =>
  n.toFixed(dp).replace(/\B(?=(\d{3})+(?!\d))/g, ',').replace(/[0-9]/g, (d) => AR_DIGITS[Number(d)]);
const EXPECTED = [
  { name: WALLET_NAMES[0], amount: ar(500, 2), currency: 'ريال سعودي' },
  { name: WALLET_NAMES[1], amount: ar(1250.5, 2), currency: 'ريال سعودي' },
  { name: WALLET_NAMES[2], amount: ar(12345678.9, 2), currency: 'ريال سعودي' },
  { name: WALLET_NAMES[3], amount: ar(42, 2), currency: 'دولار أمريكي' },
  { name: WALLET_NAMES[4], amount: ar(1234.56, 2), currency: 'دولار أمريكي' },
  { name: WALLET_NAMES[5], amount: ar(1234.567, 3), currency: 'دينار كويتي' },
];
const EXPECTED_NAMES = EXPECTED.map((e) => e.name);
const near = (a, b, tol = 1) => Math.abs(a - b) <= tol;

/** فحوص الشبكة المشتركة بين اللغتين: الصفوف والأعمدة والأسطر.
 *  amounts: الأرصدة الستة المتوقعة بأرقام لغة العرض. */
const gridChecks = async (label, dir, amounts) => {
  const tiles = await readTiles();
  check(`${label}: ست بطاقات على الرئيسية لا ثماني`, tiles.length === 6, `${tiles.length}`);

  // الصفوف: بطاقات ذات حدّ علوي واحد، ثم الترتيب داخل الصف حسب الاتجاه.
  const rows = [];
  for (const t of tiles) {
    let row = rows.find((r) => near(r.y, t.y));
    if (!row) rows.push((row = { y: t.y, tiles: [] }));
    row.tiles.push(t);
  }
  rows.sort((a, b) => a.y - b.y);
  const rowSizes = rows.map((r) => r.tiles.length);
  check(`${label}: صفّان من ثلاث بطاقات`, rowSizes.join('+') === '3+3', rowSizes.join('+'));

  const widths = tiles.map((t) => t.w);
  check(`${label}: البطاقات الست متساوية العرض`, Math.max(...widths) - Math.min(...widths) < 1, `${Math.min(...widths).toFixed(1)}–${Math.max(...widths).toFixed(1)}px`);
  const grid = await page.evaluate(() => document.querySelector('.main-wallet-grid').getBoundingClientRect().width);
  check(`${label}: ثلاثة أعمدة تملأ عرض البطاقة`, near(widths[0] * 3 + 16, grid, 1.5), `${widths[0].toFixed(1)}px × ٣ + فراغتان ٨px = ${grid.toFixed(1)}px`);

  // داخل كل صف: البطاقات متجاورة بفراغ ٨px — لا تلامس ولا تداخل.
  const gaps = [];
  for (const row of rows) {
    const line = [...row.tiles].sort((a, b) => a.x - b.x);
    for (let i = 1; i < line.length; i++) {
      gaps.push(line[i].x - (line[i - 1].x + line[i - 1].w));
    }
  }
  check(`${label}: فراغ ثابت ٨px بين بطاقات الصف`, gaps.length === 4 && gaps.every((g) => near(g, 8, 0.6)), gaps.map((g) => g.toFixed(1)).join(','));

  const readingOrder = rows.flatMap((r) =>
    [...r.tiles].sort((a, b) => (dir === 'rtl' ? b.x - a.x : a.x - b.x)),
  );
  const names = readingOrder.map((t) => t.name.text);
  check(
    `${label}: ترتيب البطاقات يتبع اتجاه السطر (${dir === 'rtl' ? 'من اليمين' : 'من اليسار'}) صفّاً صفّاً`,
    JSON.stringify(names) === JSON.stringify(EXPECTED_NAMES),
    names.join(' | '),
  );
  check(
    `${label}: لكل بطاقة ثلاثة أسطر بلا رابع`,
    tiles.every((t) => t.lines === 3 && t.name.text !== '' && t.amount.text !== '' && t.currency.text !== ''),
  );
  check(
    `${label}: الرصيد بلا رمز العملة واسم العملة في السطر الثالث`,
    tiles.every((t, i) => t.amount.text === amounts[i] && t.currency.text === EXPECTED[i].currency),
    tiles.map((t) => `${t.amount.text} / ${t.currency.text}`).join(' | '),
  );
  check(
    `${label}: الأسطر الثلاثة تبدأ من طرف السطر نفسه`,
    tiles.every((t) => near(t.amount.x, t.name.x) && near(t.currency.x, t.name.x)),
  );
  check(`${label}: محاذاة البطاقة تتبع اتجاه السطر (start)`, tiles.every((t) => t.align === 'start'), [...new Set(tiles.map((t) => t.align))].join(','));
  check(
    `${label}: لا نص يخرج من حدود بطاقته`,
    tiles.every((t) =>
      [t.name, t.amount, t.currency].every((l) => l.x >= t.x - 1 && l.right <= t.right + 1),
    ),
  );
  const long = readingOrder[3];
  check(
    `${label}: الاسم الطويل يُختصر بثلاث نقاط وكامل في سمة title`,
    long.name.sw > long.name.cw && long.title === WALLET_NAMES[3],
    `${long.name.cw}px ظاهرة من ${long.name.sw}px / title=«${long.title}»`,
  );
  const mainText = await page.evaluate(() => document.body.innerText);
  check(`${label}: المحفظتان وراء السقف غائبتان عن الرئيسية`, !mainText.includes(WALLET_NAMES[6]) && !mainText.includes(WALLET_NAMES[7]));
  check(
    `${label}: لا كتلة مجاميع ولا كلمة «مجموع» على الرئيسية`,
    (await page.locator('.main-totals').count()) === 0 && !mainText.includes('مجموع'),
  );
  return tiles;
};

// ---------- 1) العربية ----------
check('العربية: الاتجاه من اليمين إلى اليسار', (await page.evaluate(() => document.documentElement.dir)) === 'rtl');
const tilesAr = await gridChecks('العربية', 'rtl', EXPECTED.map((e) => e.amount));
check('العربية: الرصيد بأرقام عربية-هندية', tilesAr.every((t) => /^[٠-٩,.\-]+$/.test(t.amount.text)));
check(
  'العربية: الأرصدة الستة كما تُرى',
  JSON.stringify(tilesAr.map((t) => t.amount.text)) === JSON.stringify(EXPECTED.map((e) => e.amount)),
  tilesAr.map((t) => t.amount.text).join(' | '),
);
check(
  'العربية: رأس بطاقة المحافظ عنوانه «المحافظ» وزر «عرض الكل»',
  (await text('.main-card-title')) === 'المحافظ' && (await text('.main-card-view-all')).startsWith('عرض الكل'),
  `${await text('.main-card-title')} / ${await text('.main-card-view-all')}`,
);
const arrowsAr = await page.locator('.main-card-arrow').evaluateAll((els) => els.map((e) => getComputedStyle(e).transform));
check(
  'العربية: زرا «عرض الكل» (المحافظ وحركات اليوم) بسهم غير منطور يشير يساراً',
  arrowsAr.length === 2 && arrowsAr.every((a) => a === 'none' || a === 'matrix(1, 0, 0, 1, 0, 0)'),
  arrowsAr.join(' / '),
);
const lightColors = { bg: tilesAr[0].bg, fg: tilesAr[0].fg };
if (QA_DIR) await page.screenshot({ path: `${QA_DIR}/w3-main-ar.png` });

// ---------- 2) «عرض الكل» يفتح نظرة المحافظ ----------
await page.locator('.main-card-view-all').first().click();
await page.waitForTimeout(600);
check(
  '«عرض الكل» يفتح نظرة المحافظ',
  (await text('.screen-header-title')) === 'المحافظ' && (await page.locator('.top-bar').count()) === 0,
  await text('.screen-header-title'),
);
const overview = await page.evaluate(() => ({
  rows: document.querySelectorAll('.main-wallet-row').length,
  heads: [...document.querySelectorAll('.wo-head')].map((h) => ({
    name: h.querySelector('.wo-head-name').textContent.trim(),
    total: h.querySelector('.wo-head-total').textContent.trim(),
  })),
  names: [...document.querySelectorAll('.main-wallet-name')].map((e) => e.textContent.trim()),
}));
check('النظرة تعرض المحافظ الثماني كلها', overview.rows === 8, `${overview.rows}`);
// النظرة تجمّع المحافظ في أقسام عملاتها منذ 2.12.0: الريال ثم الدولار ثم
// الدينار ثم الين (المحفظة الثامنة وحدها خلف السقف).
const OVERVIEW_ORDER = [0, 1, 2, 6, 3, 4, 5, 7].map((i) => WALLET_NAMES[i]);
check(
  'النظرة تعرض المحافظ في أقسام عملاتها بترتيبها المعتمد',
  JSON.stringify(overview.names) === JSON.stringify(OVERVIEW_ORDER),
  overview.names.join(' | '),
);
// (٥٠٠ + ١٢٥٠٫٥ + ١٢٣٤٥٦٧٨٫٩ + ٧) و(٤٢ + ١٢٣٤٫٥٦) و١٢٣٤٫٥٦٧ و٠ بوحدات العرض.
const expectedTotals = [
  `${ar(500 + 1250.5 + 12345678.9 + 7, 2)} ر.س`,
  `${ar(42 + 1234.56, 2)} $`,
  `${ar(1234.567, 3)} د.ك`,
  `${ar(0, 0)} ¥`,
];
check(
  'مجاميع العملات الأربع انتقلت إلى النظرة وحُسبت صحيحة',
  overview.heads.length === 4 &&
    JSON.stringify(overview.heads.map((h) => h.name)) === JSON.stringify(['ريال سعودي', 'دولار أمريكي', 'دينار كويتي', 'ين ياباني']) &&
    JSON.stringify(overview.heads.map((h) => h.total)) === JSON.stringify(expectedTotals),
  `${overview.heads.map((h) => h.total).join(' | ')} ← المتوقع ${expectedTotals.join(' | ')}`,
);
await page.locator('.screen-header-back').click();
await page.waitForTimeout(500);
check(
  'الرجوع من النظرة يعيد بطاقات الرئيسية الست',
  (await page.locator('.main-wallet-card').count()) === 6 && (await page.locator('.top-bar').count()) === 1,
);

// ---------- 3) الإنجليزية: انعكاس تلقائي ----------
await page.evaluate(async () => {
  const s = await import('/src/services/settingsService.ts');
  await s.setLanguage('en');
});
await goHome();
check('الإنجليزية: الاتجاه انقلب إلى ltr', (await page.evaluate(() => document.documentElement.dir)) === 'ltr');
const EN_AMOUNTS = ['500.00', '1,250.50', '12,345,678.90', '42.00', '1,234.56', '1,234.567'];
const tilesEn = await gridChecks('الإنجليزية', 'ltr', EN_AMOUNTS);
check(
  'الإنجليزية: الأرصدة بأرقام لاتينية',
  JSON.stringify(tilesEn.map((t) => t.amount.text)) === JSON.stringify(EN_AMOUNTS),
  tilesEn.map((t) => t.amount.text).join(' | '),
);
check('الإنجليزية: أسماء العملات بيانات مستخدم فتبقى كما أدخلها', tilesEn.every((t, i) => t.currency.text === EXPECTED[i].currency));
check('الإنجليزية: الزر باسم «View all»', (await text('.main-card-view-all')).startsWith('View all'), await text('.main-card-view-all'));
const arrowsEn = await page.locator('.main-card-arrow').evaluateAll((els) => els.map((e) => getComputedStyle(e).transform));
check(
  'الإنجليزية: سهم «View all» ينقلب فيشير يميناً',
  arrowsEn.length === 2 && arrowsEn.every((a) => a === 'matrix(-1, 0, 0, 1, 0, 0)'),
  arrowsEn.join(' / '),
);
const enDigits = await readVisualAmounts();
check(
  'الإنجليزية: أرقام الرصيد بترتيبها المعتمد، والالتفاف إن حدث بعد الفاصلة',
  digitsOrdered(enDigits) && enDigits.every((t) => t.lines.slice(0, -1).every((l) => l.endsWith(','))),
  describeAmounts(enDigits),
);
if (QA_DIR) await page.screenshot({ path: `${QA_DIR}/w3-main-en.png` });
await page.evaluate(async () => {
  const s = await import('/src/services/settingsService.ts');
  await s.setLanguage('ar');
});
await goHome();

// ---------- 4) شاشة ضيقة 320px: لا قصّ ولا تمرير جانبي ----------
await page.setViewportSize({ width: 320, height: 568 });
await page.waitForTimeout(400);
const narrow = await page.evaluate(() => {
  const readVisualLines = (el) => {
    const chars = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const str = node.textContent;
      for (let i = 0; i < str.length; i++) {
        const range = document.createRange();
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const r = range.getBoundingClientRect();
        chars.push({ ch: str[i], x: r.x, y: r.y });
      }
    }
    const rows = [];
    for (const c of [...chars].sort((a, b) => a.y - b.y || a.x - b.x)) {
      const row = rows.find((l) => Math.abs(l.y - c.y) < 4);
      if (row) row.chars.push(c);
      else rows.push({ y: c.y, chars: [c] });
    }
    return rows.map((l) => l.chars.sort((a, b) => a.x - b.x).map((c) => c.ch).join(''));
  };
  const card = document.querySelectorAll('.main-card')[0].getBoundingClientRect();
  const tiles = [...document.querySelectorAll('.main-wallet-card')].map((t) => {
    const r = t.getBoundingClientRect();
    const amount = t.querySelector('.main-wallet-line-amount');
    const fontSize = parseFloat(getComputedStyle(amount).fontSize);
    // سطور الرصيد كما تُرى: كل سطر يقرأ من اليسار إلى اليمين
    const lines = readVisualLines(amount);
    return {
      x: r.x,
      y: r.y,
      h: r.height,
      right: r.right,
      amountClipped: amount.scrollWidth > amount.clientWidth + 1,
      logical: amount.textContent,
      lines,
      fontSize,
    };
  });
  return { card: { x: card.x, right: card.right }, tiles, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
});
check('320px: لا تمريراً جانبياً للصفحة', narrow.overflow <= 0, `${narrow.overflow}px`);
check(
  '320px: البطاقات الست باقية داخل بطاقة المحافظ',
  narrow.tiles.length === 6 && narrow.tiles.every((t) => t.x >= narrow.card.x - 1 && t.right <= narrow.card.right + 1),
);
check('320px: ما زالت ثلاث بطاقات في السطر', new Set(narrow.tiles.map((t) => Math.round(t.y))).size === 2);
check('320px: الرصيد لا يُقصّ أفقياً (يلتف داخل البطاقة عند الحاجة)', narrow.tiles.every((t) => !t.amountClipped));
// الرصيد نص واحد متصل: أرقامه بترتيبها المعتمد، والالتفاف — إن حدث —
// بعد فاصلة الآلاف فقط فلا يتجاوز سطرين ولا يُكسر داخل رقم.
check(
  '320px: أرقام الرصيد بترتيبها المعتمد والالتفاف بعد الفاصلة فقط ولا يتجاوز سطرين',
  narrow.tiles.every(
    (t) =>
      t.lines.join('') === t.logical &&
      t.lines.length <= 2 &&
      t.lines.slice(0, -1).every((l) => l.endsWith(',')),
  ),
  narrow.tiles.map((t) => `${t.logical} ← ${t.lines.join('⏎')}`).join(' | '),
);
const wrapped = narrow.tiles.filter((t) => t.lines.length > 1);
check(
  '320px: الرصيد الطويل فعلاً يلتف سطرين بعد الفاصلة لا داخل رقم',
  wrapped.length > 0 && wrapped.every((t) => t.lines.length === 2 && t.lines[0].endsWith(',')),
  wrapped.map((t) => t.lines.join('⏎')).join(' | '),
);
check(
  '320px: بطاقات الصف الواحد متساوية الارتفاع',
  narrow.tiles.slice(0, 3).every((t) => near(t.h, narrow.tiles[0].h)) && narrow.tiles.slice(3).every((t) => near(t.h, narrow.tiles[3].h)),
  `${narrow.tiles[0].h.toFixed(0)}px / ${narrow.tiles[3].h.toFixed(0)}px`,
);
const covered320 = await page.evaluate(() => {
  window.scrollTo(0, document.body.scrollHeight);
  const cards = document.querySelectorAll('.main-card');
  const last = cards[cards.length - 1].getBoundingClientRect();
  return last.bottom <= document.querySelector('.bar-add').getBoundingClientRect().top;
});
check('320px: الشريط السفلي لا يغطي آخر بطاقة عند نهاية التمرير', covered320);
if (QA_DIR) await page.screenshot({ path: `${QA_DIR}/w3-main-320.png` });
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(300);
const covered390 = await page.evaluate(() => {
  window.scrollTo(0, document.body.scrollHeight);
  const cards = document.querySelectorAll('.main-card');
  const last = cards[cards.length - 1].getBoundingClientRect();
  return last.bottom <= document.querySelector('.bar-add').getBoundingClientRect().top;
});
check('الشاشة العادية: الشريط السفلي لا يغطي آخر بطاقة عند نهاية التمرير', covered390);

// ---------- 5) الوضع الليلي ----------
await page.evaluate(async () => {
  const s = await import('/src/services/settingsService.ts');
  await s.setThemeMode('dark');
});
await goHome();
const dark = await readTiles();
check('الوضع الليلي مفعّل', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark');
check(
  'الوضع الليلي: خلفية البطاقة ولون الرصيد يتبعان الوضع',
  dark.length === 6 && dark[0].bg !== lightColors.bg && dark[0].fg !== lightColors.fg,
  `${lightColors.bg} ← ${dark[0]?.bg}`,
);
check('الوضع الليلي: الأسطر الثلاثة كما هي', dark.every((t) => t.lines === 3));
if (QA_DIR) await page.screenshot({ path: `${QA_DIR}/w3-main-ar-dark.png` });

// ---------- 6) بلا محافظ نشطة: لا بطاقات ولا زر «عرض الكل» ----------
await page.evaluate(async () => {
  const s = await import('/src/services/settingsService.ts');
  await s.setThemeMode('light');
  const w = await import('/src/services/walletService.ts');
  for (const wallet of await w.listWallets()) await w.archiveWallet(wallet.id);
});
await goHome();
const hintAllArchived = await page.evaluate(async () => (await import('/src/app/i18n.ts')).t('wallet.allArchivedHomeHint'));
const hintNoneWallet = await page.evaluate(async () => (await import('/src/app/i18n.ts')).t('wallet.noneHint'));
const empty = await page.evaluate(() => {
  const [walletCard, eventsCard] = document.querySelectorAll('.main-card');
  return {
    tiles: document.querySelectorAll('.main-wallet-card').length,
    grid: document.querySelectorAll('.main-wallet-grid').length,
    walletViewAll: walletCard.querySelectorAll('.main-card-view-all').length,
    eventsViewAll: eventsCard.querySelectorAll('.main-card-view-all').length,
    hint: walletCard.querySelector('.empty-state p')?.textContent ?? '',
  };
});
check('بلا محافظ نشطة: لا بطاقات ولا شبكة على الرئيسية', empty.tiles === 0 && empty.grid === 0, `${empty.tiles} / ${empty.grid}`);
check(
  'كل المحافظ مؤرشفة: زر «عرض الكل» ظاهر في بطاقة المحافظ (كان يختفي قبل 2.31.0)',
  // 2.31.0 (بأمر المالك «تمام»): الزر يظهر عند وجود مؤرشفة ليُفتح طريق النظرة
  empty.walletViewAll === 1,
  `viewAll=${empty.walletViewAll}`,
);
// 2.30.0: المحافظ موجودة لكنها مؤرشفة، فلا يقال «لا توجد محافظ، أنشئ واحدة»
check(
  'كل المحافظ مؤرشفة: الرئيسية تقول «كل محافظك مؤرشفة» وتوجّه إلى «عرض الكل»، لا «أنشئ محفظة»',
  empty.hint === hintAllArchived && empty.hint !== hintNoneWallet && !empty.hint.includes('إنشاء'),
  empty.hint,
);
// 2.31.0: الطريق الذي تذكره الرسالة قائم فعلاً — الزر يفتح النظرة وقسم المؤرشفة فيها
await page.locator('.main-card-view-all').first().click();
await page.waitForTimeout(600);
const overviewText = await page.locator('body').innerText();
check(
  'الطريق المذكور في الرسالة: «عرض الكل» يفتح النظرة وقسم «محافظ مؤرشفة» ظاهر',
  overviewText.includes('محافظ مؤرشفة') && (await page.locator('button:has-text("استرجاع")').count()) >= 1,
  `استرجاع=${await page.locator('button:has-text("استرجاع")').count()}`,
);

await browser.close();
console.log(`\nالنتيجة: ${pass}/${total}`);
process.exit(pass === total ? 0 : 1);
