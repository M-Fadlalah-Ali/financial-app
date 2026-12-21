// فحص برمجي للشريطين (الموجة 2 — 2.25.0) على متصفح حقيقي.
//
// التشغيل (بعد npm run dev):
//   NODE_PATH=$(npm root -g) node scripts/verify-bars.mjs
//
// يثبّت ما لا يُثبت في بيئة node: المواضع على الشاشة (الخطط أقصى
// اليمين والتقارير أقصى اليسار في العربية، وانعكاسهما في الإنجليزية)،
// وهندسة الشريط المسطح وزر الإضافة الدائري البارز، وحصر الشريطين في الرئيسية، والتنقل الحقيقي
// لكل مدخل، وعدم انقطاع النصوص على شاشة ضيقة، واتباع الوضع الليلي.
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
/**
 * ok شرط ناجح إذا كان true حصراً؛ detail نص يُطبع للتوثيق فقط. (2.26.0:
 * كان الفحص يعدّ أي قيمة غير فارغة نجاحاً — فكانت فحوص «للعرض فقط» تمرّ
 * مهما كانت النتيجة، وأحدها يمرّ حتى عند فشل شرطه لأن نص الفشل غير فارغ.)
 */
const check = (k, ok, detail = '') => {
  total++;
  if (ok === true) pass++;
  console.log(`${ok === true ? 'PASS' : 'FAIL'} | ${k}${detail ? `: ${detail}` : ''}`);
};
const box = async (selector, nth = 0) =>
  page.locator(selector).nth(nth).boundingBox();
const centerX = (b) => b.x + b.width / 2;
const text = async (selector) =>
  (await page.locator(selector).first().textContent())?.trim() ?? '';

// ---------- البذر ----------
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(800);
await page.evaluate(async () => {
  const onb = await import('/src/services/onboardingService.ts');
  const wallet = await onb.completeOnboarding({
    currency: { name: 'ريال سعودي', code: 'SAR', symbol: 'ر.س', decimalPlaces: 2 },
    walletName: 'المحفظة الرئيسية',
    initialBalance: 500, // ٥٠٠٫٠٠ — وحدات العرض كما يكتبها المستخدم
    firstDayOfWeek: 0,
    themeMode: 'light',
  });
  const t = new Date();
  t.setDate(t.getDate() - 12);
  const person = await import('/src/services/personService.ts');
  const debt = await import('/src/services/debtService.ts');
  // دين متأخر 12 يوماً: يرفع عدّاد جرس الشريط العلوي. الموجة 4: أربعة
  // ديون (أربعة أشخاص) حتى يتجاوز قسم «الديون» في الدرج حد المعاينة
  // الثلاثي فيظهر زر «عرض الكل» الذي يفتح شاشة ركن التنبيهات الكاملة
  // (مسارها الجديد بعد الموجة 4 — الجرس يفتح الدرج).
  const names = ['سارة', 'ليلى', 'نورة', 'هند'];
  for (const nm of names) {
    const p = await person.createPerson({ name: nm });
    await debt.createDebt({
      personId: p, type: 'PAYABLE', walletId: wallet,
      amountStored: 400_000, date: t.toISOString().slice(0, 10),
      dueDate: t.toISOString().slice(0, 10), notes: `قرض ${nm}`,
    });
  }
  // الموجة 4: نوقف تذكير الديون حتى لا يسجّل إقلاعُ التطبيق حدث
  // «نقص إذن الإشعارات» (مفعّل افتراضياً ومتصفح الفحص بلا إذن) فيغيّر
  // رقم الشارة المتوقع. الشارة تعكس المستحق وحده هنا.
  const settings = await import('/src/services/settingsService.ts');
  await settings.setDebtRemindersEnabled(false);
  const log = await import('/src/services/notificationLogService.ts');
  await log.clearNotificationEvents();
});
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(900);

const VW = 390;
const goHome = async () => {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(700);
};

// ---------- 1) الشريط العلوي ----------
check('الشريط العلوي ظاهر في الرئيسية', await page.locator('.top-bar').isVisible());
check('اسم التطبيق عنوان الشريط', (await text('.top-bar-title')) === 'التطبيق المالي');
const actions = page.locator('.top-bar-action');
check('ثلاثة مداخل بالأيقونات', (await actions.count()) === 3);
const labels = await actions.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
check('أسماء قارئ الشاشة بترتيب [الإعدادات، التنبيهات، البحث]', labels.length === 3 && labels[0] === 'الإعدادات' && labels[1] === 'التنبيهات: ٤' && labels[2] === 'البحث', JSON.stringify(labels));
const written = await actions.evaluateAll((els) =>
  els.map((e) => (e.innerText || '').replace(/[٠-٩0-9]/g, '').trim()),
);
check('لا اسم مكتوب داخل الأزرار الثلاثة', written.every((s) => s === ''));
const badge = await text('.top-bar-badge');
check('شارة العدد على الجرس بأرقام عربية-هندية', badge === '٤');
const titleBox = await box('.top-bar-title');
const gearBox = await box('.top-bar-settings');
const bellBox = await box('.top-bar-bell');
const searchBox = await box('.top-bar-search');
check('العربية: الاسم يميناً والمداخل يساراً', titleBox.x > gearBox.x && searchBox.x + searchBox.width < titleBox.x);
check('العربية: الترس بجوار الاسم ثم الجرس ثم البحث عند الطرف', gearBox.x > bellBox.x && bellBox.x > searchBox.x);
check('المداخل في منطقة لمس 44px على الأقل', (await actions.evaluateAll((els) => els.every((e) => e.offsetWidth >= 44 && e.offsetHeight >= 44))));

// ---------- 2) الشريط السفلي: الترتيب والهندسة ----------
check('الشريط السفلي ظاهر', await page.locator('.bottom-bar').isVisible());
check('أربعة تبويبات وزر إضافة واحد', (await page.locator('.bar-item').count()) === 4 && (await page.locator('.bar-add').count()) === 1);
const tabs = await page.locator('.bar-item').evaluateAll((els) =>
  els.map((e) => ({ tab: e.dataset.tab, label: (e.textContent || '').trim(), x: e.getBoundingClientRect().x })),
);
const byX = [...tabs].sort((a, b) => b.x - a.x).map((t) => t.tab);
check('العربية: الترتيب من اليمين إلى اليسار', byX.join(' > ') === 'plans > debts > budget > reports', byX.join(' > '));
check('العربية: الخطط أقصى اليمين والتقارير أقصى اليسار', byX[0] === 'plans' && byX[1] === 'debts' && byX[2] === 'budget' && byX[3] === 'reports');
check('أسماء التبويبات بالعربية', tabs.map((t) => t.label).join(' / ') === 'الخطط / الديون / الميزانية / التقارير', tabs.map((t) => t.label).join(' / '));
const addBox = await box('.bar-add');
const baseBox = await box('.bar-base');
const flatTop = baseBox.y;
const addStyle = await page.evaluate(() => {
  const s = getComputedStyle(document.querySelector('.bar-add'));
  return { radius: s.borderRadius, w: s.width, h: s.height };
});
check('زر الإضافة في منتصف الشاشة أفقياً', Math.abs(centerX(addBox) - VW / 2) < 1);
// 2.29.0 — الخيار ب: شريط مسطح وزر دائري بارز بلا قوس.
check('لا قوس: عنصر القوس غاب من الشريط', (await page.locator('.bar-dome').count()) === 0);
check(
  'زر الإضافة دائرة 56px (مساحة لمس 56×56)',
  Math.abs(addBox.width - 56) <= 0.5 && Math.abs(addBox.height - 56) <= 0.5 && (addStyle.radius === '50%' || parseFloat(addStyle.radius) >= 28) && Math.abs(parseFloat(addStyle.w) - 56) <= 0.5 && Math.abs(parseFloat(addStyle.h) - 56) <= 0.5,
  `${addBox.width}×${addBox.height} ${addStyle.radius}`,
);
const rise = flatTop - addBox.y;
// 2.30.0 — موضع الزر يُقاس من الحافة السفلية للشريط (أمر المالك)، لا من حدّه العلوي
const gapBelow = baseBox.y + baseBox.height - (addBox.y + addBox.height);
check('2.30.0: أسفل زر الإضافة فوق الحافة السفلية للشريط بمسافة 8px', Math.abs(gapBelow - 8) <= 1, `${gapBelow.toFixed(1)}px`);
check('2.30.0: بروز الزر فوق حدّ الشريط العلوي 8px (كان 28px)', Math.abs(rise - 8) <= 1, `${rise.toFixed(1)}px`);
check('نصوص التبويبات الأربعة لا تمر تحت زر الإضافة', await page.evaluate(() => {
  const a = document.querySelector('.bar-add').getBoundingClientRect();
  return [...document.querySelectorAll('.bar-item')].every((e) => {
    const r = e.getBoundingClientRect();
    return r.right <= a.x || r.x >= a.right;
  });
}));
check('الشريط لا يغطي آخر بطاقة عند نهاية التمرير', await page.evaluate(() => {
  window.scrollTo(0, document.body.scrollHeight);
  const cards = document.querySelectorAll('.main-card');
  const last = cards[cards.length - 1].getBoundingClientRect();
  const add = document.querySelector('.bar-add').getBoundingClientRect();
  return last.bottom <= add.top;
}));
check('لا زر عائم ولا صف جرس ولا مدخل بحث ولا بطاقتا الميزانية والخطط', await page.evaluate(() =>
  ['.main-fab', '.notif-bell-row', '.search-opener', '.budget-card-rows', '.home-plan-row', '.bar-spacer']
    .every((s) => document.querySelector(s) === null),
));

// ---------- 3) الشريطان يلتصقان عند التمرير ----------
await page.setViewportSize({ width: 390, height: 520 });
await page.waitForTimeout(300);
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await page.waitForTimeout(300);
const scrolledTop = await box('.top-bar');
const scrolledBottom = await box('.bottom-bar');
check('الشريط العلوي يلتصق بأعلى الشاشة عند التمرير', scrolledTop.y === 0);
check('الشريط السفلي ثابت أسفل الشاشة عند التمرير', Math.round(scrolledBottom.y + scrolledBottom.height) === 520);
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(300);

// ---------- 4) ما خرج من الشاشات الأخرى ----------
const gone = async () =>
  (await page.locator('.top-bar').count()) === 0 &&
  (await page.locator('.bottom-bar').count()) === 0;
const openFromTop = async (selector) => {
  await goHome();
  await page.locator(selector).click();
  await page.waitForTimeout(500);
};
const backHome = async () => {
  await page.locator('.screen-header-back').click();
  await page.waitForTimeout(500);
};

await openFromTop('.top-bar-settings');
check('الترس يفتح الإعدادات', (await text('.screen-header-title')) === 'الإعدادات');
check('الشريطان مغيبان في الإعدادات', await gone());
await backHome();
check('العودة إلى الرئيسية تعيد الشريطين', (await page.locator('.top-bar').count()) === 1 && (await page.locator('.bottom-bar').count()) === 1);

// الموجة 4 (2.28.0): الجرس يفتح درج التنبيهات لا شاشة كاملة — والشاشة
// الكاملة تبقى خلف «عرض الكل» في الدرج. الشريطان يبقيان في الرئيسية
// والدرج فوقهما (لوحة جزئية لا شاشة جديدة).
await openFromTop('.top-bar-bell');
check('الجرس يفتح درج التنبيهات (الموجة 4)', await page.locator('.notif-drawer').isVisible());
check('الرئيسية خلف الدرج: الشريطان باقيان', (await page.locator('.top-bar').count()) === 1 && (await page.locator('.bottom-bar').count()) === 1);
check('طبقة الإغلاق فوق الرئيسية وتحت الدرج', await page.locator('.notif-drawer-backdrop').isVisible());
await page.locator('.notif-drawer-close').click();
await page.waitForTimeout(400);
check('إغلاق الدرج يعيد الرئيسية سليمة', (await page.locator('.top-bar').count()) === 1 && !(await page.locator('.notif-drawer').isVisible()));

await openFromTop('.top-bar-search');
check('البحث يفتح شاشة البحث', (await text('.screen-header-title')) === 'البحث');
check('حقل البحث موجود', await page.locator('.search-input').isVisible());
check('الشريطان مغيبان في البحث', await gone());
await backHome();

const tabTargets = [
  ['plans', 'plan.financialPlans'],
  ['debts', 'reports.debts'],
  ['budget', 'budget.title'],
  ['reports', 'reports.title'],
];
const expectedTitles = {
  'plan.financialPlans': (await page.evaluate(async () => (await import('/src/app/i18n.ts')).t('plan.financialPlans'))),
  'reports.debts': (await page.evaluate(async () => (await import('/src/app/i18n.ts')).t('reports.debts'))),
  'budget.title': 'الميزانية الشهرية',
  'reports.title': (await page.evaluate(async () => (await import('/src/app/i18n.ts')).t('reports.title'))),
};
for (const [tab, key] of tabTargets) {
  await openFromTop(`[data-tab="${tab}"]`);
  const title = await text('.screen-header-title');
  check(`تبويب ${tab} يفتح شاشته`, title === expectedTitles[key]);
  check(`الشريطان مغيبان في ${tab}`, await gone());
  await backHome();
}

await goHome();
await page.locator('.bar-add').click();
await page.waitForTimeout(600);
check('زر الإضافة يفتح نافذة الحركة', await page.locator('.tx-split-toggle').isVisible());
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
check('إغلاق النافذة يعيد الشريطين', (await page.locator('.top-bar').count()) === 1 && (await page.locator('.bar-add').isVisible()));

// ---------- 5) الإنجليزية: انعكاس تلقائي ----------
await page.evaluate(async () => {
  const s = await import('/src/services/settingsService.ts');
  await s.setLanguage('en');
});
await goHome();
check('الاتجاه انقلب إلى ltr', (await page.evaluate(() => document.documentElement.dir)) === 'ltr');
check('اسم التطبيق بالإنجليزية', (await text('.top-bar-title')) === 'Financial App');
const tabsEn = await page.locator('.bar-item').evaluateAll((els) =>
  els.map((e) => ({ tab: e.dataset.tab, label: (e.textContent || '').trim(), x: e.getBoundingClientRect().x })),
);
const byXEn = [...tabsEn].sort((a, b) => a.x - b.x).map((t) => t.tab);
check('الإنجليزية: الترتيب من اليسار إلى اليمين', byXEn.join(' > ') === 'plans > debts > budget > reports', byXEn.join(' > '));
check('الإنجليزية: الخطط أقصى اليسار والتقارير أقصى اليمين', byXEn.join() === 'plans,debts,budget,reports');
check('أسماء التبويبات بالإنجليزية', tabsEn.map((t) => t.label).join(' / ') === 'Plans / Debts / Budget / Reports', tabsEn.map((t) => t.label).join(' / '));
check('ترتيب الشجرة لم يتغير بتغير اللغة', (await page.locator('.bar-item').evaluateAll((els) => els.map((e) => e.dataset.tab).join())) === 'plans,debts,budget,reports');
const titleEn = await box('.top-bar-title');
const gearEn = await box('.top-bar-settings');
const searchEn = await box('.top-bar-search');
check('الإنجليزية: الاسم يساراً والمداخل يميناً', titleEn.x < gearEn.x && searchEn.x + searchEn.width > titleEn.x + titleEn.width);
check('إنجليزية: الترس بجوار الاسم والبحث عند الطرف', gearEn.x < searchEn.x);
check('شارة الجرس برقم لاتيني', (await text('.top-bar-badge')) === '4');
if (QA_DIR) await page.screenshot({ path: `${QA_DIR}/w2-main-en.png` });

// ---------- 6) الوضع الليلي: القاعدة والشريط العلوي بلون واحد ----------
await page.evaluate(async () => {
  const s = await import('/src/services/settingsService.ts');
  await s.setThemeMode('dark');
});
await goHome();
const colors = await page.evaluate(() => {
  const base = getComputedStyle(document.querySelector('.bar-base')).backgroundColor;
  const top = getComputedStyle(document.querySelector('.top-bar')).backgroundColor;
  return { base, top, theme: document.documentElement.dataset.theme };
});
check('الوضع الليلي مفعّل', colors.theme === 'dark', colors.theme);
check('القاعدة والشريط العلوي بلون الخلفية نفسه في الليلي', colors.base === colors.top);
const baseRgb = colors.base.match(/\d+/g)?.map(Number) ?? [];
check('لون الخلفية الليلي داكن ومن التوكنات', baseRgb.length === 3 && Math.max(...baseRgb) < 80, colors.base);
if (QA_DIR) await page.screenshot({ path: `${QA_DIR}/w2-main-en-dark.png` });
await page.evaluate(async () => {
  const s = await import('/src/services/settingsService.ts');
  await s.setThemeMode('light');
  await s.setLanguage('ar');
});

// ---------- 7) شاشة ضيقة: لا قصّ ولا تمرير جانبي ----------
await goHome();
await page.setViewportSize({ width: 320, height: 568 });
await page.waitForTimeout(400);
check('عرض الصفحة يساوي الشاشة الضيقة', (await page.evaluate(() => document.documentElement.scrollWidth)) === 320);
check('نصوص التبويبات الأربعة غير مقصوصة على 320px', await page.locator('.bar-item').evaluateAll((els) =>
  els.every((e) => e.scrollWidth <= e.clientWidth && e.getBoundingClientRect().width >= 44),
));
check('زر الإضافة ما زال في المنتصف على 320px', Math.abs(centerX(await box('.bar-add')) - 160) < 1);
check('الشريط العلوي لا يعرض تمريراً جانبياً على 320px', await page.evaluate(() => document.querySelector('.top-bar').scrollWidth <= 320));
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(300);

// ---------- 8) لافتة التحديث تنزل تحت الشريط العلوي في الرئيسية ----------
const banner = await page.evaluate(() => {
  const probe = document.createElement('div');
  probe.className = 'update-banner update-banner-below-top-bar';
  const plain = document.createElement('div');
  plain.className = 'update-banner';
  document.body.append(probe, plain);
  const below = parseFloat(getComputedStyle(probe).top);
  const normal = parseFloat(getComputedStyle(plain).top);
  const topBar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--top-bar-height'));
  probe.remove();
  plain.remove();
  return { below, normal, topBar };
});
// القاعدة: اللافتة تنزل بمقدار ارتفاع الشريط العلوي (توكنه) دون غيره.
check(
  'لافتة التحديث تنزل تحت الشريط العلوي بمقدار ارتفاعه',
  banner.topBar > 0 && Math.abs(banner.below - banner.normal - banner.topBar) < 0.5,
  `${banner.normal}px ← ${banner.below}px (ارتفاع الشريط العلوي ${banner.topBar}px)`,
);

// ---------- 9) جولة الاتجاهين: كل شاشة يمكن الوصول إليها من الشريطين ----------
// إصلاح الاتجاه (إزالة تثبيت rtl من body) ينعكس على كل الشاشة، فتُفحص
// هنا في اللغتين: لا تجاوز أفقي، عنوان الرأس ملتصق بزر الرجوع، سهم
// الرجوع يشير إلى الخلف، وتواضع الرئيسية ونافذة الحركة يتبع الاتجاه.
const sweepScreens = async (label) => {
  const dir = await page.evaluate(() => document.documentElement.dir);
  // الموجة 4: الجرس يفتح درجاً لا شاشة، فشاشة «ركن التنبيهات» تُفتح
  // هنا عبر الدرج: جرس ← «عرض الكل».
  const targets = [
    ['.top-bar-settings', 'settings.title'],
    ['@drawer-full', 'notifications.title'],
    ['.top-bar-search', 'search.title'],
    ['[data-tab="plans"]', 'plan.financialPlans'],
    ['[data-tab="debts"]', 'reports.debts'],
    ['[data-tab="budget"]', 'budget.title'],
    ['[data-tab="reports"]', 'reports.title'],
  ];
  const broken = [];
  for (const [selector, key] of targets) {
    if (selector === '@drawer-full') {
      // فتح شاشة ركن التنبيهات عبر الدرج (مسارها بعد الموجة 4).
      await goHome();
      await page.locator('.top-bar-bell').click();
      await page.waitForTimeout(400);
      const viewAll = page.locator('.notif-drawer .notif-link', {
        hasText: /عرض الكل|View all/,
      });
      if ((await viewAll.count()) > 0) {
        await viewAll.first().click();
      } else {
        // لا معروضات تتجاوز المعاينة → الوصول من زر «عرض الكل» الرئيسي
        // في الدرج غير موجود؛ نفتح الشاشة عبر الحزمة الفارغة: زر العنوان.
        await page.locator('.notif-drawer-title').click();
      }
      await page.waitForTimeout(500);
    } else {
      await openFromTop(selector);
    }
    const r = await page.evaluate(() => {
      const range = document.createRange();
      const title = document.querySelector('.screen-header-title');
      range.selectNodeContents(title);
      const text = range.getBoundingClientRect();
      const back = document.querySelector('.screen-header-back').getBoundingClientRect();
      const arrow = getComputedStyle(document.querySelector('.screen-header-back svg')).transform;
      return {
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        title: (title.textContent || '').trim(),
        // مسافة نص العنوان عن زر الرجوع في جهته القريبة
        gap: document.documentElement.dir === 'rtl' ? back.left - text.right : text.left - back.right,
        flipped: arrow === 'matrix(-1, 0, 0, 1, 0, 0)',
      };
    });
    const ok = r.overflow <= 0 && r.gap >= -1 && r.gap < 16 && r.title !== '' && r.flipped === (dir === 'ltr');
    if (!ok) broken.push(`${selector} → ${JSON.stringify(r)}`);
    await backHome();
  }
  check(`${label}: سبع شاشات بلا تجاوز وبعنوان ملتصق بزر رجوع يشير للخلف`, broken.length === 0, broken.join(' | '));

  await goHome();
  // 2.26.0 (الموجة 3): بطاقة المحفظة ثلاثة أسطر تبدأ كلها من طرف السطر،
  // وزر «عرض الكل» في رأس البطاقة بسهم يشير إلى الأمام.
  const main = await page.evaluate(() => {
    const x = (sel) => document.querySelector(sel).getBoundingClientRect().x;
    const nameX = x('.main-wallet-line-name');
    const amountX = x('.main-wallet-line-amount');
    const currencyX = x('.main-wallet-line-currency');
    const arrow = getComputedStyle(document.querySelector('.main-card-arrow')).transform;
    return {
      nameX, amountX, currencyX, arrow,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  const aligned = [main.amountX, main.currencyX].every((v) => Math.abs(v - main.nameX) < 1);
  check(`${label}: أسطر بطاقة المحفظة الثلاثة من طرف السطر نفسه على الرئيسية`, aligned && main.overflow <= 0);
  check(`${label}: سهم «عرض الكل» على الرئيسية يشير إلى الأمام`, (main.arrow === 'matrix(-1, 0, 0, 1, 0, 0)') === (dir === 'ltr'));

  await page.locator('.bar-add').click();
  await page.waitForTimeout(600);
  const labelSide = await page.evaluate(() => {
    const input = document.querySelector('.floating-input input');
    const lab = input.parentElement.querySelector('label');
    if (!lab) return 'no-label';
    const i = input.getBoundingClientRect();
    const l = lab.getBoundingClientRect();
    return document.documentElement.dir === 'rtl'
      ? Math.abs(i.right - l.right) < 24
      : Math.abs(i.left - l.left) < 24;
  });
  check(`${label}: عنوان الحقل العائم في بداية سطر الحقل`, labelSide);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
};
await sweepScreens('العربية');
await page.evaluate(async () => {
  const s = await import('/src/services/settingsService.ts');
  await s.setLanguage('en');
});
await goHome();
await sweepScreens('الإنجليزية');
await page.evaluate(async () => {
  const s = await import('/src/services/settingsService.ts');
  await s.setLanguage('ar');
});
await goHome();
check('العودة إلى العربية بعد الجولة', (await page.evaluate(() => document.documentElement.dir)) === 'rtl' && (await text('.top-bar-title')) === 'التطبيق المالي');

if (QA_DIR) {
  await goHome();
  await page.screenshot({ path: `${QA_DIR}/w2-main-ar.png` });
}

await browser.close();
console.log(`\nالنتيجة: ${pass}/${total}`);
process.exit(pass === total ? 0 : 1);
