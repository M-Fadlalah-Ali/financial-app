// فحص وظيفي (2.27.0): منع أرشفة عملة لها محافظ نشطة.
// يبذر عملتين ومحفظة نشطة بالدولار، ثم يثبت أن الخدمة ترفض الأرشفة، وأن
// الشاشة تعرض رسالة الرفض بالعربية والإنجليزية، وأن الأرشفة تنجح بعد
// أرشفة المحفظة. بمنهج verify-bars.mjs: كل فحص يمرّ بشرط صارم.
import { chromium } from 'playwright';

const BASE = process.env.APP_URL ?? 'http://localhost:5173';
const MESSAGE_AR =
  'لا يمكن أرشفة عملة لها محافظ نشطة. أرشف محافظها أولاً.';
const MESSAGE_EN =
  'Cannot archive a currency with active wallets. Archive its wallets first.';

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
  console.log(
    `${ok === true ? 'PASS' : 'FAIL'} | ${k}${detail ? `: ${detail}` : ''}`,
  );
};

// ---------- 1) البذر ورفض الخدمة ----------
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(800);
const seeded = await page.evaluate(async () => {
  const onb = await import('/src/services/onboardingService.ts');
  await onb.completeOnboarding({
    currency: { name: 'ريال سعودي', code: 'SAR', symbol: 'ر.س', decimalPlaces: 2 },
    walletName: 'المحفظة الرئيسية',
    initialBalance: 500,
    firstDayOfWeek: 0,
    themeMode: 'light',
  });
  const cur = await import('/src/services/currencyService.ts');
  const wal = await import('/src/services/walletService.ts');
  const usd = await cur.createCurrency({
    name: 'دولار أمريكي',
    code: 'USD',
    symbol: '$',
    decimalPlaces: 2,
  });
  const walletId = await wal.createWallet({
    name: 'دولار نقد',
    currencyId: usd,
    initialBalance: 50,
  });
  let message = '';
  try {
    await cur.archiveCurrency(usd);
  } catch (e) {
    message = e.message;
  }
  const after = await cur.listCurrencies();
  return {
    usd,
    walletId,
    message,
    usdArchived: after.find((c) => c.id === usd)?.isArchived,
  };
});
check(
  'الخدمة ترفض أرشفة عملة لها محفظة نشطة برسالتها',
  seeded.message === MESSAGE_EN,
  seeded.message,
);
check('العملة بقيت غير مؤرشفة بعد الرفض', seeded.usdArchived === false);

// ---------- 2) الشاشة: العربية ----------
const openCurrenciesTab = async () => {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await page.locator('.top-bar-settings').click();
  await page.waitForTimeout(500);
  await page.locator('.settings-tab').nth(2).click();
  await page.waitForTimeout(400);
};
// صف العملة لا يحمل معرفها في شجرة الصفحة (SortableItem يستعمله مفتاحاً
// داخلياً)، فيُحدَّد الصف برمز العملة في سطره الفرعي.
const usdRow = () => page.locator('.settings-row', { hasText: 'USD' });
const tryArchiveFromScreen = async () => {
  await usdRow().locator('.settings-row-action').click();
  await page.waitForTimeout(500);
  return (await page.locator('.inline-warning').first().textContent())?.trim() ?? '';
};

await openCurrenciesTab();
check(
  'صف الدولار ظاهر في تبويب العملات',
  (await usdRow().count()) === 1,
);
check(
  'الشاشة تعرض رسالة الرفض بالعربية',
  (await tryArchiveFromScreen()) === MESSAGE_AR,
);
check(
  'صف الدولار ما زال ظاهراً وغير مؤرشف',
  (await usdRow().count()) === 1 &&
    !((await usdRow().locator('.settings-row-subtitle').textContent()) ?? '').includes(
      'مؤرشفة',
    ),
);

// ---------- 3) الشاشة: الإنجليزية ----------
await page.evaluate(async () => {
  const s = await import('/src/services/settingsService.ts');
  await s.setLanguage('en');
});
await openCurrenciesTab();
check(
  'الشاشة تعرض رسالة الرفض بالإنجليزية',
  (await tryArchiveFromScreen()) === MESSAGE_EN,
);

// ---------- 4) بعد أرشفة المحفظة تنجح أرشفة العملة ----------
await page.evaluate(async (walletId) => {
  const wal = await import('/src/services/walletService.ts');
  await wal.archiveWallet(walletId);
}, seeded.walletId);
await openCurrenciesTab();
check(
  'صف الدولار ظاهر قبل الأرشفة الناجحة',
  (await usdRow().count()) === 1,
);
await usdRow().locator('.settings-row-action').click();
await page.waitForTimeout(500);
const finalState = await page.evaluate(async (usd) => {
  const cur = await import('/src/services/currencyService.ts');
  const list = await cur.listCurrencies();
  return list.find((c) => c.id === usd)?.isArchived;
}, seeded.usd);
check(
  'لا رسالة رفض بعد أرشفة المحفظة',
  (await page.locator('.inline-warning').count()) === 0,
);
check('العملة صارت مؤرشفة فعلاً', finalState === true);
check(
  'صف الدولار غاب من قائمة النشطة',
  (await usdRow().count()) === 0,
);

await page.evaluate(async () => {
  const s = await import('/src/services/settingsService.ts');
  await s.setLanguage('ar');
});
await browser.close();

console.log(`النتيجة: ${pass}/${total}`);
if (pass !== total) process.exit(1);
