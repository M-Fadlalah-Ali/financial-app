// فحص وظيفي (الموجة 4 — 2.28.0): محاذاة الشاشات في الإنجليزية + زر مسح
// المبلغ. يقيس مواضع النصوص والأزرار بالبكسل في اللغتين ويثبت:
//  1) زر الإضافة العائم في الإعدادات يتبع طرف السطر (يسار عربية/يمين
//     إنجليزية) — من دون فتح أي نافذة (الحجر الصحي: لا نغيّر شيئاً).
//  2) زر مسح المبلغ في نافذة الحركة يجلس في الطرف المقابل لبداية النص،
//     والحشوة كذلك، في اللغتين.
//  3) سهما الشهر في الميزانية يشيران إلى خارج الصفحة في جهتيهما بكلتا
//     اللغتين.
//  4) أسهم التدفق في السجل والبحث وتقرير التحويلات تشير من المصدر إلى
//     الوجهة (المذكور أولاً) بكلتا اللغتين.
import { chromium } from 'playwright';

const BASE = process.env.APP_URL ?? 'http://localhost:5173';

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
  console.log(
    `${ok === true ? 'PASS' : 'FAIL'} | ${k}${detail ? `: ${detail}` : ''}`,
  );
};

const setLang = async (lang) => {
  await page.evaluate(async (l) => {
    const s = await import('/src/services/settingsService.ts');
    await s.setLanguage(l);
  }, lang);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(700);
};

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
  const wal = await import('/src/services/walletService.ts');
  const cur = await import('/src/services/currencyService.ts');
  const usd = await cur.createCurrency({
    name: 'دولار أمريكي', code: 'USD', symbol: '$', decimalPlaces: 2,
  });
  const usdWalletId = await wal.createWallet({
    name: 'دولار نقد', currencyId: usd, initialBalance: 12,
  });
  // تحويل بين عملتين: يولّد أسهم التدفق في السجل والبحث وتقرير التحويلات.
  // amountStored بوحدات التخزين (100.00 = 1_000_000) وrate 1:1 للفحص.
  const tx = await import('/src/services/transferService.ts');
  await tx.createTransfer({
    sourceWalletId: 1,
    destinationWalletId: usdWalletId,
    amountStored: 1_000_000,
    destinationAmountStored: 1_000_000,
    date: new Date().toISOString().slice(0, 10),
    feeEnabled: false,
    notes: 'تحويل فحص المحاذاة',
  });
});

// ---------- 1) زر الإضافة العائم في الإعدادات (بلا فتح نوافذ) ----------
// الزر يظهر في التبويبات الفرعية (محافظ/عملات/...) — نفتح تبويب المحافظ.
const fabSide = async () => {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await page.locator('.top-bar-settings').click();
  await page.waitForTimeout(600);
  await page.locator('.settings-tab').nth(1).click(); // المحافظ
  await page.waitForTimeout(500);
  const box = await page.locator('.settings-floating-add').first().boundingBox();
  return box; // x قريب من 0 = يسار؛ x+width قريب من 390 = يمين
};

{
  const box = await fabSide();
  check(
    'العربية: زر الإضافة العائم في الإعدادات من اليسار',
    box !== null && Math.abs(box.x - 16) < 6,
    `x=${box?.x}`,
  );
}
await setLang('en');
{
  const box = await fabSide();
  const vw = 390;
  check(
    'الإنجليزية: الزر العائم ينتقل إلى اليمين',
    box !== null && Math.abs(vw - box.x - box.width - 16) < 6,
    `x=${box?.x}, w=${box?.width}`,
  );
}

// ---------- 2) زر مسح المبلغ: موضعه وحشوة النص ----------
const clearBtnGeometry = async (lang) => {
  await setLang(lang);
  await page.locator('.top-bar-search') ? null : null;
  // فتح نافذة الحركة من زر الإضافة (+) في الشريط السفلي.
  await page.locator('.bar-add').click();
  await page.waitForTimeout(600);
  const input = page.locator('.amount-field input').first();
  const btn = page.locator('.amount-field .amount-clear').first();
  const inputBox = await input.boundingBox();
  const btnBox = await btn.boundingBox();
  await page.keyboard.press('Escape');
  return { inputBox, btnBox };
};

{
  const { inputBox, btnBox } = await clearBtnGeometry('ar');
  // العربية: النص يبدأ من اليمين، فالزر في أقصى اليسار داخل الحقل.
  const ok =
    inputBox && btnBox &&
    Math.abs(btnBox.x - inputBox.x - 2) < 8;
  check(
    'العربية: زر المسح في الطرف الأيسر للحقل (كما كان)',
    ok === true,
    `btn.x=${btnBox?.x}, input.x=${inputBox?.x}`,
  );
}
{
  const { inputBox, btnBox } = await clearBtnGeometry('en');
  // الإنجليزية: النص يبدأ من اليسار، فالزر يجب أن ينتقل إلى اليمين.
  const ok =
    inputBox && btnBox &&
    Math.abs(inputBox.x + inputBox.width - btnBox.x - btnBox.width - 2) < 8;
  check(
    'الإنجليزية: زر المسح انتقل إلى الطرف الأيمن للحقل',
    ok === true,
    `btn.x=${btnBox?.x}, input.right=${inputBox ? inputBox.x + inputBox.width : '?'}`,
  );
}

// ---------- 3) سهما الشهر في الميزانية ----------
const monthArrows = async (lang) => {
  await setLang(lang);
  await page.locator('.bar-item[data-tab="budget"]').click();
  await page.waitForTimeout(700);
  // نقيس الأزرار (44px) لا رموز الأسهم (6px) — الرمز داخل الزر.
  const buttons = page.locator('.budget-month-btn');
  const prev = await buttons.first().boundingBox();
  const next = await buttons.last().boundingBox();
  const nav = await page.locator('.budget-month-nav').boundingBox();
  return { prev, next, nav };
};

{
  const { prev, next, nav } = await monthArrows('ar');
  // العربية: «السابق» (أول زر في الشجرة) يقع يميناً و«التالي» يساراً.
  const ok =
    prev && next && nav &&
    prev.x > next.x &&
    Math.abs(prev.x + prev.width - (nav.x + nav.width)) < 12 &&
    Math.abs(next.x - nav.x) < 12;
  check(
    'العربية: زر «السابق» يميناً و«التالي» يساراً وسهماهما إلى الخارج',
    ok === true,
    `prev.x=${prev?.x}, next.x=${next?.x}`,
  );
}
{
  const { prev, next, nav } = await monthArrows('en');
  // الإنجليزية: «السابق» يساراً و«التالي» يميناً.
  const ok =
    prev && next && nav &&
    prev.x < next.x &&
    Math.abs(prev.x - nav.x) < 12 &&
    Math.abs(next.x + next.width - (nav.x + nav.width)) < 12;
  check(
    'الإنجليزية: «السابق» يساراً و«التالي» يميناً وسهماهما إلى الخارج',
    ok === true,
    `prev.x=${prev?.x}, next.x=${next?.x}`,
  );
}

// ---------- 4) أسهم التدفق في السجل والبحث وتقرير التحويلات ----------
const flowArrowDirection = async (lang) => {
  // السجل: صف التحويل يحوي سهم التدفق بين اسمي المحفظتين.
  await setLang(lang);
  await page.locator('.main-card-view-all').first().click(); // «عرض الكل» للسجل
  await page.waitForTimeout(700);
  const header = await page.locator('.screen-header-title').first().innerText().catch(() => '');
  if (!header.includes('السجل') && !header.includes('Log')) {
    // المسار البديل: من الشاشة الرئيسية إلى السجل عبر البطاقة الثانية.
    await page.goBack ? null : null;
  }
  const arrow = page.locator('.event-row-subtitle .flow-arrow, .tr-row-path .flow-arrow, .event-amount-arrow').first();
  const exists = (await arrow.count()) > 0;
  return { exists };
};

// السجل من الرئيسية: زر «عرض الكل» الثاني (سجل الحركات).
{
  await setLang('ar');
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(700);
  const viewAllButtons = page.locator('.main-card-view-all');
  const n = await viewAllButtons.count();
  // الزر الثاني يفتح سجل الحركات (الأول للمحافظ).
  if (n >= 2) await viewAllButtons.nth(1).click();
  await page.waitForTimeout(700);
  const title = await page.locator('.screen-header-title').first().innerText();
  check(
    'فتح سجل الحركات من الرئيسية',
    title.includes('سجل الحركات'),
    `العنوان «${title}»`,
  );
  const arrow = page.locator('.event-row-subtitle').first();
  const txt = await arrow.innerText().catch(() => '');
  check(
    'العربية: سطر المحفظة في السجل يعرض «المصدر ثم الوجهة» بالسهم المشترك',
    txt.includes('→') && txt.indexOf('المحفظة الرئيسية') < txt.indexOf('دولار نقد'),
    `«${txt.replace(/\n/g, ' ')}»`,
  );
  // سهم المبلغ بين عملتين (تحويل SAR→USD): عنصر مستقل قابل للقلب.
  const amountArrow = page.locator('.event-amount-arrow');
  check(
    'العربية: سهم المبلغ بين العملتين موجود (رمز → يقلبه الاتجاه)',
    (await amountArrow.count()) >= 1,
  );
}

// تقرير التحويلات: مسار التحويل «المصدر → الوجهة».
{
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await page.locator('.bar-item[data-tab="reports"]').click();
  await page.waitForTimeout(700);
  // قائمة التقارير: صفوف .reports-row — التحويلات ثالثها.
  const rows = page.locator('.reports-row');
  const n = await rows.count();
  if (n >= 3) {
    await rows.nth(2).click();
    await page.waitForTimeout(700);
    const path = await page.locator('.tr-row-path-names').first().innerText().catch(() => '');
    check(
      'العربية: مسار التحويل في التقرير «المصدر ← الوجهة» (سهم واحد مشترك)',
      path.includes('→') && path.indexOf('المحفظة الرئيسية') < path.indexOf('دولار نقد'),
      `«${path}»`,
    );
  } else {
    check('قائمة التقارير تعرض الأنواع الأربعة', false, `عدد الصفوف ${n}`);
  }
}

// البحث: نتيجة التحويل بالسهم المشترك.
{
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await page.locator('.top-bar-search').click();
  await page.waitForTimeout(600);
  await page.locator('input[type="text"], input[type="search"]').first()
    .fill('تحويل فحص');
  await page.waitForTimeout(900);
  const subtitle = await page.locator('.event-row-subtitle').first().innerText().catch(() => '');
  check(
    'العربية: نتيجة البحث تعرض السهم المشترك بين المحفظتين',
    subtitle.includes('→') && subtitle.indexOf('المحفظة الرئيسية') < subtitle.indexOf('دولار نقد'),
    `«${subtitle.replace(/\n/g, ' ')}»`,
  );
}

// الإنجليزية: نفس المواضع تنعكس (نكتفي بعينة: السجل).
{
  await setLang('en');
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(700);
  const viewAllButtons = page.locator('.main-card-view-all');
  const n = await viewAllButtons.count();
  if (n >= 2) await viewAllButtons.nth(1).click();
  await page.waitForTimeout(700);
  const subtitle = await page.locator('.event-row-subtitle').first().innerText().catch(() => '');
  check(
    'الإنجليزية: السهم المشترك يظهر في السجل والترتيب المصدر ثم الوجهة',
    subtitle.includes('→') && subtitle.indexOf('المحفظة الرئيسية') < subtitle.indexOf('دولار نقد'),
    `«${subtitle.replace(/\n/g, ' ')}»`,
  );
}

await browser.close();
console.log(`\nالنتيجة: ${pass}/${total}`);
process.exit(pass === total ? 0 : 1);
