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

// =====================================================================
// قسم «محافظ مؤرشفة» المطوي في نظرة المحافظ (د3)
// =====================================================================
const openOverview = async () => {
  await page.locator('.main-card-view-all').first().click();
  await page.waitForTimeout(600);
};
await openOverview();
const headTotalBefore = await page.locator('.wo-head-total').first().innerText();
check('قبل الأرشفة: لا قسم للمؤرشفة', (await page.locator('.collapse').count()) === 0);
await page.keyboard.press('Escape').catch(() => {});
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(600);

// نؤرشف محفظتين جديدتين برصيد (الرصيد لا يظهر في القسم ولا يدخل في الإجمالي)
const archivedInfo = await page.evaluate(async () => {
  const wal = await import('/src/services/walletService.ts');
  const a = await wal.createWallet({ name: 'مدخرات قديمة', currencyId: 1, initialBalance: 300 });
  const b = await wal.createWallet({ name: 'محفظة مجمدة', currencyId: 1, initialBalance: 0 });
  await wal.archiveWallet(a);
  await wal.archiveWallet(b);
  return { a, b };
});
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(700);
await openOverview();

const section = page.locator(`#wo-archived-${await page.evaluate(async () => (await (await import('/src/db/database.ts')).db.table('currencies').toArray())[0].id)}`).first();
const sections = page.locator('.wo-section .collapse');
check('قسم «محافظ مؤرشفة» ظاهر أسفل قسم العملة (مرة واحدة)', (await sections.count()) === 1);
check('مطوٍ افتراضياً', (await page.locator('.collapse-toggle').first().getAttribute('aria-expanded')) === 'false');
check('العدد في العنوان: 2', (await page.locator('.collapse-count').first().innerText()) === '2');
check('الصفوف مخفية والطي مغلق', !(await page.locator('.wo-archived-row').first().isVisible()));
check('لا أرصدة في القسم المؤرشف', (await page.locator('.wo-archived .main-wallet-balance').count()) === 0);
check('إجمالي العملة لم يتغير بأرشفة محفظة برصيد 300', (await page.locator('.wo-head-total').first().innerText()) === headTotalBefore,
  `${headTotalBefore} ← ${await page.locator('.wo-head-total').first().innerText()}`);
await page.screenshot({ path: `${SHOTS}/archived-collapsed-ar.png` });

await page.locator('.collapse-toggle').first().click();
await page.waitForTimeout(300);
check('الفتح يعرض الصفين: الاسم وحالة الأرشفة وزر الاسترجاع', (await page.locator('.wo-archived-row').count()) === 2 &&
  (await page.locator('.wo-archived-row').first().isVisible()) &&
  (await page.locator('.wo-archived-badge').first().innerText()) === 'مؤرشفة' &&
  (await page.locator('.wo-restore').count()) === 2);
check('أسماء المؤرشفة: مدخرات قديمة ومحفظة مجمدة', (await page.locator('.wo-archived-row').nth(0).innerText()).includes('مدخرات قديمة') &&
  (await page.locator('.wo-archived-row').nth(1).innerText()).includes('محفظة مجمدة'));
check('اسم زر الاسترجاع للقارئ الشاشة باسم المحفظة', (await page.locator('.wo-restore').first().getAttribute('aria-label')) === 'استرجاع مدخرات قديمة');
check('المؤرشفة ليست في قائمة المحافظ النشطة', !((await page.locator('.wo-wallets').first().innerText()).includes('مدخرات قديمة')));
const restoreBox = await page.locator('.wo-restore').first().boundingBox();
const nameBox = await page.locator('.wo-archived-row .main-wallet-name').first().boundingBox();
check('زر الاسترجاع في الطرف المقابل للاسم (يسار العربية)، بارتفاع لمس 44', restoreBox && nameBox && restoreBox.x < nameBox.x && Math.abs(restoreBox.height - 44) < 1,
  `restore.x=${restoreBox?.x}, name.x=${nameBox?.x}, h=${restoreBox?.height}`);
await page.screenshot({ path: `${SHOTS}/archived-open-ar.png` });

await page.locator('.wo-restore').first().click();
await page.waitForTimeout(500);
check('الاسترجاع يعيد المحفظة إلى قائمة عملتها النشطة', (await page.locator('.wo-wallets').first().innerText()).includes('مدخرات قديمة'));
check('بعد الاسترجاع: بقيت مؤرشفة واحدة والعدد 1', (await page.locator('.wo-archived-row').count()) === 1 &&
  (await page.locator('.collapse-count').first().innerText()) === '1' &&
  !((await page.locator('.wo-archived').first().innerText()).includes('مدخرات قديمة')));
check('لا رسالة خطأ بعد استرجاع ناجح', (await page.locator('.wo-restore-error').count()) === 0);

// الإنجليزية
await setLang('en');
await openOverview();
check('الإنجليزية: عنوان القسم والعدد', (await page.locator('.collapse-title').first().innerText()) === 'Archived wallets' &&
  (await page.locator('.collapse-count').first().innerText()) === '1');
await page.locator('.collapse-toggle').first().click();
await page.waitForTimeout(300);
check('الإنجليزية: الحالة والزر', (await page.locator('.wo-archived-badge').first().innerText()) === 'Archived' &&
  (await page.locator('.wo-restore').first().innerText()) === 'Restore');
await page.screenshot({ path: `${SHOTS}/archived-open-en.png` });
await setLang('ar');

// =====================================================================
// تأكيد الأرشفة باسم العنصر (د4) — من نافذة المحفظة في الإعدادات
// =====================================================================
const openWalletDialog = async (title) => {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await page.locator('.top-bar-settings').click();
  await page.waitForTimeout(600);
  await page.locator('.settings-tab').nth(1).click(); // المحافظ
  await page.waitForTimeout(500);
  await page.locator('.settings-row', { hasText: title }).first().click();
  await page.waitForTimeout(500);
};
const walletArchived = (name) => page.evaluate(async (n) => {
  const { db } = await import('/src/db/database.ts');
  const w = (await db.table('wallets').toArray()).find((x) => x.name === n);
  return w ? w.isArchived === true : null;
}, name);
const confirmOverlay = () => page.locator('.modal-overlay').last();

await openWalletDialog('دولار نقد');
await page.locator('.modal-btn', { hasText: /^أرشفة$/ }).first().click();
await page.waitForTimeout(400);
check('نافذة التأكيد تذكر اسم المحفظة بين معلّمي التنصيص',
  (await confirmOverlay().locator('.modal-body').innerText()).startsWith('أرشفة ‹دولار نقد›؟'),
  (await confirmOverlay().locator('.modal-body').innerText()).slice(0, 40));
check('النص الكامل: تختفي من القوائم والتقارير والاستعادة',
  (await confirmOverlay().locator('.modal-body').innerText()).includes('ويبقى تاريخها كاملاً في التقارير، ويمكنك استعادتها لاحقاً.'));
check('الزران «تراجع» و«أرشفة»', (await confirmOverlay().locator('.modal-btn.secondary').innerText()) === 'تراجع' &&
  (await confirmOverlay().locator('.modal-btn.primary, .modal-btn.danger').innerText()) === 'أرشفة');
check('التأكيد ليس زر خطر (الأرشفة قابلة للاستعادة)', (await confirmOverlay().locator('.modal-btn.danger').count()) === 0);
await page.screenshot({ path: `${SHOTS}/archive-confirm-ar.png` });

await confirmOverlay().locator('.modal-btn.secondary').click();
await page.waitForTimeout(400);
check('«تراجع» يغلق التأكيد وتبقى نافذة المحفظة والمحفظة نشطة',
  (await page.locator('.modal-overlay').count()) === 1 && (await walletArchived('دولار نقد')) === false);

await page.locator('.modal-btn', { hasText: /^أرشفة$/ }).first().click();
await page.waitForTimeout(300);
await confirmOverlay().locator('.modal-btn.primary').click();
await page.waitForTimeout(500);
check('«أرشفة» يؤرشف فعلاً ويغلق النافذة', (await walletArchived('دولار نقد')) === true && (await page.locator('.modal-overlay').count()) === 0);

// الإنجليزية: محفظة أخرى، ثم تراجع
await setLang('en');
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
await page.locator('.top-bar-settings').click();
await page.waitForTimeout(600);
await page.locator('.settings-tab').nth(1).click();
await page.waitForTimeout(500);
await page.locator('.settings-row', { hasText: 'مدخرات قديمة' }).first().click();
await page.waitForTimeout(500);
await page.locator('.modal-btn', { hasText: /^Archive$/ }).first().click();
await page.waitForTimeout(400);
check('الإنجليزية: النص بالاسم والزران Cancel/Archive',
  (await confirmOverlay().locator('.modal-body').innerText()).startsWith('Archive ‹مدخرات قديمة›?') &&
  (await confirmOverlay().locator('.modal-btn.secondary').innerText()) === 'Cancel' &&
  (await confirmOverlay().locator('.modal-btn.primary').innerText()) === 'Archive');
await confirmOverlay().locator('.modal-btn.secondary').click();
await page.waitForTimeout(300);
check('الإنجليزية: التراجع لا يؤرشف', (await walletArchived('مدخرات قديمة')) === false);
await setLang('ar');

// =====================================================================
// صف اللغة أعلى الترحيب + حقل الرصيد الظاهر دائماً (د5) — سياق جديد بلا بيانات
// =====================================================================
const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const p2 = await ctx2.newPage();
p2.setDefaultTimeout(12_000);
const readSetting = (key) => p2.evaluate(async (k) => {
  const { db } = await import('/src/db/database.ts');
  const row = await db.table('settings').where('key').equals(k).first();
  return row ? row.value : null;
}, key);
const onbState = () => p2.evaluate(() => ({
  dir: document.documentElement.dir,
  title: document.querySelector('.onboarding-title')?.textContent ?? '',
  firstDay: document.querySelector('#onb-first-day')?.value ?? '',
  currency: document.querySelector('#onb-currency')?.textContent ?? '',
  walletName: document.querySelector('#onb-wallet-name')?.value ?? '',
  balance: document.querySelector('#onb-balance')?.value ?? '',
  pressed: [...document.querySelectorAll('.onb-lang-btn')].map((b) => `${b.lang}=${b.getAttribute('aria-pressed')}`),
}));

await p2.goto(BASE, { waitUntil: 'networkidle' });
await p2.waitForTimeout(800);
{
  const st = await onbState();
  const langBox = await p2.locator('.onb-lang').boundingBox();
  const titleBox = await p2.locator('.onboarding-title').boundingBox();
  check('الترحيب يبدأ بالعربية: rtl والزر العربي مختار والصف أعلى العنوان',
    st.dir === 'rtl' && st.pressed.join() === 'ar=true,en=false' && langBox.y < titleBox.y,
    `dir=${st.dir}, lang.y=${langBox?.y}, title.y=${titleBox?.y}`);
  check('الاسم الافتراضي للمحفظة بالعربية: الصندوق', st.walletName === 'الصندوق', st.walletName);
  check('حقل الرصيد ظاهر بلا زر «المزيد من الخيارات»', (await p2.locator('#onb-balance').count()) === 1 &&
    (await p2.locator('.onb-more').count()) === 0 && (await p2.locator('.onb-theme').count()) === 0);
  check('ملاحظة التغطية الجزئية للإنجليزية ظاهرة', (await p2.locator('.onb-lang-note').innerText()) === 'الإنجليزية متاحة بتغطية جزئية.');
  check('اللغة في الإعدادات قبل الاختيار: بلا صف (الافتراضية العربية)', (await readSetting('app_language')) === null);
  await p2.screenshot({ path: `${SHOTS}/onboarding-ar.png` });
}

// اختيارات ثم تغيير اللغة: تُحفظ
await p2.locator('#onb-first-day').selectOption('0');
await p2.locator('#onb-currency').click();
await p2.waitForTimeout(400);
await p2.locator('.onb-currency-row', { hasText: 'SAR' }).first().click();
await p2.waitForTimeout(300);
await p2.locator('#onb-wallet-name').fill('مطعم البيت');
await p2.locator('#onb-balance').fill('1250');
await p2.waitForTimeout(200);
await p2.locator('.onb-lang-btn[lang="en"]').click();
await p2.waitForTimeout(900);
{
  const st = await onbState();
  check('الضغط على English يقلب الشاشة فوراً: ltr والعنوان مترجم والزر الإنجليزي مختار',
    st.dir === 'ltr' && st.title === 'Welcome to the Financial App' && st.pressed.join() === 'ar=false,en=true',
    `dir=${st.dir}, title=${st.title}, pressed=${st.pressed}`);
  check('الاختيارات بقيت بعد قلب اللغة: أول الأسبوع والعملة والاسم والرصيد',
    st.firstDay === '0' && st.currency.includes('SAR') && st.walletName === 'مطعم البيت' && st.balance === '1,250',
    `${st.firstDay} | ${st.currency} | ${st.walletName} | ${st.balance}`);
  check('اللغة حُفظت في الإعدادات لحظة الاختيار', (await readSetting('app_language')) === 'en');
  check('أسماء اللغتين بلغتهما في الإنجليزية أيضاً', (await p2.locator('.onb-lang-btn[lang="ar"]').innerText()) === 'العربية' &&
    (await p2.locator('.onb-lang-btn[lang="en"]').innerText()) === 'English');
  await p2.screenshot({ path: `${SHOTS}/onboarding-en.png` });
}
await p2.locator('.onb-lang-btn[lang="ar"]').click();
await p2.waitForTimeout(900);
{
  const st = await onbState();
  check('العودة إلى العربية تعيد rtl والاختيارات', st.dir === 'rtl' && st.firstDay === '0' && st.walletName === 'مطعم البيت' && st.balance === '1,250');
  check('الاسم الذي كتبه المستخدم بيده لا يتبع اللغة', st.walletName === 'مطعم البيت');
}

// الاسم الافتراضي يتبع اللغة إن لم يُعدَّل
const ctx3 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const p3 = await ctx3.newPage();
p3.setDefaultTimeout(12_000);
await p3.goto(BASE, { waitUntil: 'networkidle' });
await p3.waitForTimeout(800);
await p3.locator('.onb-lang-btn[lang="en"]').click();
await p3.waitForTimeout(900);
check('من لم يعدّل الاسم: يتبع اللغة (Cash box في الإنجليزية)', (await p3.locator('#onb-wallet-name').inputValue()) === 'Cash box',
  await p3.locator('#onb-wallet-name').inputValue());
await p3.locator('.onb-lang-btn[lang="ar"]').click();
await p3.waitForTimeout(900);
check('وبالعودة: الصندوق', (await p3.locator('#onb-wallet-name').inputValue()) === 'الصندوق');
await ctx3.close();

// إتمام الترحيب بالإنجليزية: التطبيق كله إنجليزي والبيانات كما أُدخلت
await p2.locator('.onb-lang-btn[lang="en"]').click();
await p2.waitForTimeout(900);
await p2.locator('.onb-start').click();
await p2.waitForTimeout(1200);
{
  const saved = await p2.evaluate(async () => {
    const { db } = await import('/src/db/database.ts');
    const wallets = await db.table('wallets').toArray();
    const events = await db.table('financialEvents').toArray();
    const lang = await db.table('settings').where('key').equals('app_language').first();
    return {
      wallet: wallets[0]?.name,
      balance: events.find((e) => e.type === 'INITIAL_BALANCE')?.amount,
      lang: lang?.value,
      dir: document.documentElement.dir,
      onboardingGone: document.querySelector('.onboarding') === null,
    };
  });
  check('بعد الإتمام: الترحيب اختفى والتطبيق إنجليزي (ltr والمهداف en)',
    saved.onboardingGone && saved.dir === 'ltr' && saved.lang === 'en', JSON.stringify(saved));
  check('المحفظة باسم المستخدم ورصيدها 1,250 كما أُدخلا قبل تغيير اللغة مرتين',
    saved.wallet === 'مطعم البيت' && saved.balance === 12_500_000, `${saved.wallet} / ${saved.balance}`);
}
await ctx2.close();

console.log(`\n${pass}/${total} فحوص ناجحة`);
await browser.close();
process.exit(pass === total ? 0 : 1);
