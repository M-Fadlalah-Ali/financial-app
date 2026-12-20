/**
 * توليد لقطات الشاشات — مواصفة 2.10.0 §3 (بند ب).
 *
 * التشغيل:
 *   1) npm run dev            (خادم تطوير على 5173)
 *   2) NODE_PATH=$(npm root -g) node scripts/take-screenshots.mjs
 *
 * المنهج: بذر البيانات من وحدات الخدمات نفسها داخل سياق المتصفح (استيراد
 * ديناميكي عبر خادم Vite)، ثم نقر التنقل الحقيقي — فاللقطة تصوّر ما يراه
 * المستخدم عبر المسار نفسه. العودة إلى الرئيسية بإعادة تحميل الجذر:
 * تحديدية ولا تعتمد على بنية أزرار الرجوع. القفل يُفعَّل أخيراً للقطة
 * LockScreen ثم يُعطل كي لا يفسد جلسة قادمة. المقاس 390×844 ×2 = 780×1688
 * مطابق للقطات القائمة.
 */
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const BASE = process.env.APP_URL ?? 'http://localhost:5173';
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'screenshots');
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  locale: 'ar',
});
const page = await context.newPage();
page.setDefaultTimeout(20_000);

const shot = async (name) => {
  await page.waitForTimeout(400); // اكتمال الرسوم والخطوط
  await page.screenshot({ path: join(OUT, name) });
  console.log('لقطة:', name);
};

/** العودة إلى الرئيسية بإعادة تحميل الجذر (تحديدية). */
const home = async () => {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
};

// ---------- البذر ----------
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(800);

// 0) شاشة الدخول قبل البذر (ع4/ع7 — مواصفة 2.13.0 §6): الأساسيات
//    الثلاث وزر «المزيد من الخيارات» الظاهر فوراً وسطر الثقة.
await shot('onboarding.png');

const seed = await page.evaluate(async () => {
  const d = (k) => {
    const t = new Date();
    t.setDate(t.getDate() - k);
    return t.toISOString().slice(0, 10);
  };

  const onb = await import('/src/services/onboardingService.ts');
  const mainWallet = await onb.completeOnboarding({
    currency: { name: 'ريال سعودي', code: 'SAR', symbol: 'ر.س', decimalPlaces: 2 },
    walletName: 'المحفظة الرئيسية',
    initialBalance: 500, // ٥٠٠٫٠٠ — وحدات العرض كما يكتبها المستخدم
    firstDayOfWeek: 0,
    themeMode: 'light',
  });

  const cur = await import('/src/services/currencyService.ts');
  const currencies = await cur.listCurrencies();
  const sar = currencies.find((c) => c.code === 'SAR');
  const usd = await cur.createCurrency({
    name: 'دولار أمريكي', code: 'USD', symbol: '$', decimalPlaces: 2,
  });

  const wal = await import('/src/services/walletService.ts');
  // initialBalance لوحدات العرض (ما يكتبه المستخدم): 80 = ٨٠٫٠٠ و12 = ١٢٫٠٠.
  // (قبل 2.27.0 كانت القيمتان 800_000 و120_000 بوحدات مخزّنة فظهر الرصيدان
  // 800,000.00 و120,000.00 في اللقطات.)
  const cash = await wal.createWallet({
    name: 'المحفظة النقدية', currencyId: sar.id, initialBalance: 80,
  });
  const usdWallet = await wal.createWallet({
    name: 'محفظة الدولار', currencyId: usd, initialBalance: 12,
  });

  const person = await import('/src/services/personService.ts');
  const ahmad = await person.createPerson({ name: 'أحمد' });
  const sara = await person.createPerson({ name: 'سارة' });

  const ev = await import('/src/services/eventService.ts');
  await ev.createStandardEvent({ type: 'INCOME', walletId: cash, amountStored: 1_500_000, date: d(12), notes: 'راتب الشهر' });
  await ev.createStandardEvent({ type: 'EXPENSE', walletId: cash, amountStored: 145_000, date: d(10), notes: 'بقالة المنزل' });
  await ev.createStandardEvent({ type: 'EXPENSE', walletId: cash, amountStored: 60_000, date: d(5), notes: 'وقود' });
  await ev.createStandardEvent({ type: 'INCOME', walletId: usdWallet, amountStored: 200_000, date: d(8), notes: 'عمل حر' });

  const tr = await import('/src/services/transferService.ts');
  await tr.createTransfer({
    sourceWalletId: mainWallet, destinationWalletId: cash,
    date: d(6), amountStored: 150_000, feeEnabled: false,
  });
  const crossNotes = [];
  try {
    await tr.createTransfer({
      sourceWalletId: mainWallet, destinationWalletId: usdWallet,
      date: d(2), amountStored: 500_000, destinationAmountStored: 130_000,
      feeEnabled: false,
    });
  } catch (e) {
    crossNotes.push('تحويل بين العملتين لم يُبذر: ' + e.message);
  }

  const debt = await import('/src/services/debtService.ts');
  const dRec = await debt.createDebt({
    personId: ahmad, type: 'RECEIVABLE', walletId: mainWallet,
    amountStored: 750_000, date: d(20), notes: 'سلفة أحمد',
  });
  await debt.addPayment({
    debtId: dRec, walletId: mainWallet, date: d(3),
    destinationAmountStored: 250_000, feeEnabled: false,
  });
  await debt.createDebt({
    personId: sara, type: 'PAYABLE', walletId: cash,
    amountStored: 400_000, date: d(15), notes: 'قرض سارة',
    // 2.18.0 (ع4) — استحقاق فائت (قبل 12 يوماً) ليظهر الدين في ركن
    // التنبيهات (d(k) تعني «قبل k يوماً» في هذا السكربت).
    dueDate: d(12),
  });

  const plan = await import('/src/services/planService.ts');
  const planId = await plan.createPlan({
    name: 'ادخار للصيف', type: 'saving', currencyId: sar.id,
    totalAmountStored: 3_000_000, walletSourceId: mainWallet,
    scheduleMethod: 'auto', scheduleFrequency: 'weekly',
    schedulePosition: 'first', scheduleWeekStart: 0, scheduleCount: 12,
    scheduleStartDate: d(7),
  });

  // 2.14.0 (ع6) — خطة يدوية بالبذر: دفعاتها مُدخلة واحداً واحداً
  // والإجمالي محسوب من مجموعها، وأول دفعتها منفَّذة لتظهر أحوال
  // الدفعات (منفَّذة/متوقَّعة) في تفاصيل الخطة.
  const manualPlanId = await plan.createPlan({
    name: 'جمعية الحي', type: 'association', currencyId: sar.id,
    totalAmountStored: 1_200_000, personId: sara,
    scheduleMethod: 'manual',
    initialPayments: [
      { expectedDate: d(5), expectedAmountStored: 400_000 },
      { expectedDate: d(-20), expectedAmountStored: 400_000 },
      { expectedDate: d(-50), expectedAmountStored: 400_000 },
    ],
  });
  const manualPayments = await plan.listPlanPayments(manualPlanId);
  await plan.executePlanPayment({
    planPaymentId: manualPayments[0].id, walletId: mainWallet,
    date: d(3), direction: 'pay', accountingNature: 'expense',
  });

  // 2.15.0 (ع6) — قالب خاص بالبذر ليظهر في نافذة الإدارة والمنتقي.
  const tpl = await import('/src/services/templateService.ts');
  await tpl.createPlanTemplate({
    name: 'جمعية رمضان', planType: 'association',
    frequency: 'semi_monthly', position: 'last', count: 15,
  });

  // 2.20.0 (ع5) — وسوم البذر: وسمان بلونين وإسنادهما لحركتين
  // ليتظهر الشرائح في سجل الحركات والفلتر في لقطة السجل.
  const tagSvc = await import('/src/services/tagService.ts');
  const tripTag = await tagSvc.createTag({
    name: 'رحلة العقار', color: '#1e88e5',
  });
  const projTag = await tagSvc.createTag({
    name: 'مشاريع', color: '#f9a825',
  });
  const { db: seedDb } = await import('/src/db/database.ts');
  const allEvents = await seedDb.table('financialEvents').toArray();
  const expenses = allEvents.filter((e) => e.type === 'EXPENSE');
  if (expenses.length > 0) {
    await tagSvc.setEventTags(expenses[0].id, [tripTag]);
  }
  if (expenses.length > 1) {
    await tagSvc.setEventTags(expenses[1].id, [projTag]);
  }

  // الميزانية الشهرية (ع5.3 — 2.11.0 §6): سقوف الشهر الحالي + مصروفات
  // مصنفة تعطي الحالات الثلاث (قرب السقف، تجاوز، بداية).
  const cat = await import('/src/services/categoryService.ts');
  const foodCat = await cat.createCategory({ name: 'طعام ومشتريات', type: 'EXPENSE' });
  const transportCat = await cat.createCategory({ name: 'مواصلات', type: 'EXPENSE' });
  const healthCat = await cat.createCategory({ name: 'صحة', type: 'EXPENSE' });

  // 2.22.0 §8 — فاتورة تقسيم: 3 بنود بتصنيفاتها كمجموعة واحدة (150 ر.س).
  const split = await import('/src/services/splitTransactionService.ts');
  await split.createSplitTransaction({
    type: 'EXPENSE',
    walletId: cash,
    date: d(0),
    totalAmountStored: 15_000,
    items: [
      { amountStored: 7_000, categoryId: foodCat, notes: 'خضار وفواكه' },
      { amountStored: 5_000, categoryId: healthCat, notes: 'مسكن' },
      { amountStored: 3_000, categoryId: transportCat, notes: 'توصيل' },
    ],
    notes: 'فاتورة السوبرماركت',
  });

  await ev.createStandardEvent({ type: 'EXPENSE', walletId: cash, amountStored: 85_000, date: d(0), notes: 'خروج مع أحمد', categoryId: foodCat });
  await ev.createStandardEvent({ type: 'EXPENSE', walletId: cash, amountStored: 135_000, date: d(3), notes: 'عروض الأسبوع', categoryId: foodCat });
  await ev.createStandardEvent({ type: 'EXPENSE', walletId: cash, amountStored: 70_000, date: d(0), notes: 'وقود إضافي', categoryId: transportCat });
  await ev.createStandardEvent({ type: 'EXPENSE', walletId: cash, amountStored: 55_000, date: d(2), notes: 'تاكسي المطار', categoryId: transportCat });

  const bud = await import('/src/services/budgetService.ts');
  const thisMonth = d(0).slice(0, 7);
  // السقوف بحجم اقتصاد البذر نفسه (مصروفات الموجة الثالثة بوحدات
  // المخزن ×10^4): 22/26 = 84.6% (قرب السقف)، 12.5/10 = 125% (تجاوز)،
  // 0/40 = بداية — الحالات الثلاث كما نصّت مواصفة 2.11.0 §6.
  await bud.setBudget({ categoryId: foodCat, month: thisMonth, amount: '26', currencyId: sar.id });
  await bud.setBudget({ categoryId: transportCat, month: thisMonth, amount: '10', currencyId: sar.id });
  await bud.setBudget({ categoryId: healthCat, month: thisMonth, amount: '40', currencyId: sar.id });

  // 2.18.0 (ع4) — قاعدة تكرار بالبذر: راتب شهري على تصنيف إيراد.
  // تنبيه إشارة: d(k) في هذا السكربت تعني «قبل k يوماً» — فالقاعدة
  // بدأت قبل 35 يوماً فاستحقاقها الأول ماضٍ ويظهر في ركن التنبيهات
  // ليقرأه المستخدم ويسجله بضغطة (قرار 2.18.0: لا إدراج صامت).
  // تصحيح موثق: بذر 2.17.0 استعمل d(-35) فكان مستقبلياً ولم يولّد
  // شيئاً — وادعاء «الدليل الحي» في تقرير 2.17.0 كان خطأً يصححه
  // هذا التوثيق (سجل 04_changelog).
  const salaryCat = await cat.createCategory({ name: 'راتب', type: 'INCOME' });
  const rec = await import('/src/services/recurringService.ts');
  await rec.createRecurringTransaction({
    name: 'راتب شهري', type: 'INCOME', amount: 800_000,
    currencyId: sar.id, walletSourceId: mainWallet, categoryId: salaryCat,
    frequency: 'monthly', position: 'first',
    startDate: d(35),
  });

  return { mainWallet, cash, usdWallet, planId, crossNotes };
});
console.log('بذر:', JSON.stringify(seed));
if (seed.crossNotes?.length) console.warn(seed.crossNotes.join('\n'));

// الرئيسية بعد البذر (الموجة 2 — 2.25.0): الشريط العلوي (الاسم وثلاث
// أيقونات) والسفلي بقوسه وزر الإضافة فيه، وبطاقة المحافظ وحركات اليوم.
await home();
await shot('main.png');

// 0-ب) درج التنبيهات (الموجة 4 — 2.28.0): الرئيسية ← جرس الشريط العلوي
// يفتح الدرج الجزئي — قسم «يحتاج انتباهك» (القاعدة المستحقة والدين
// المتأخر ودفعة الخطة) وسجل الأحداث في الأسفل. (قبل فتح نافذة الحركة
// كي لا يحجب الغطاء الشريطين.)
await page.locator('.top-bar-bell').click();
await page.waitForTimeout(600);
await shot('notifications.png');
await page.locator('.notif-drawer-close').click();
await page.waitForTimeout(300);
await home();

await page.locator('.bar-add').click();
await page.waitForTimeout(400);
await shot('add-transaction.png');

// ---------- التنقل والالتقاط ----------
// التبويبات بمحدداتها الثابتة (data-tab) لا بأرقامها الترتيبية: ترتيب
// الشريط تغيّر في 2.25.0 [الخطط، الديون، +، الميزانية، التقارير].
// 1) نظرة المحافظ: الرئيسية ← «عرض الكل» في بطاقة المحافظ (منذ 2.26.0 —
// كان رأس البطاقة كلّه زراً باسم «المحافظ»)
await home();
await page.locator('.main-card', { hasText: 'المحافظ' }).getByRole('button', { name: /عرض الكل/ }).click();
await shot('wallets-overview.png');

// 2) تفاصيل الدين: الرئيسية ← الديون ← أول دين (اسم الشخص مضمون بالبذر)
await home();
await page.locator('[data-tab="debts"]').click();
await page.waitForTimeout(400);
await page.getByText('أحمد').first().click();
await shot('debt-details.png');

// قائمة الديون (مكمّل خطوة 2): من الرئيسية ← تبويب الديون.
await home();
await page.locator('[data-tab="debts"]').click();
await shot('debts.png');

// 3) الخطط وتفاصيلها
await home();
await page.locator('[data-tab="plans"]').click();
await shot('plans.png');
await page.getByText('ادخار للصيف').first().click();
await shot('plan-details.png');

// 3-ب) الجدولة اليدوية (2.14.0 §5): تفاصيل الخطة اليدوية بأحوال
// دفعاتها، ثم حوار الإنشاء بمحرّر الدفعات اليدوي.
await home();
await page.locator('[data-tab="plans"]').click();
await page.getByText('جمعية الحي').first().click();
await shot('manual-plan-details.png');

await home();
await page.locator('[data-tab="plans"]').click();
await page.getByRole('button', { name: '+ إضافة خطة' }).click();
await page.waitForTimeout(300);
await page
  .locator('.form-select', { hasText: 'طريقة الجدولة' })
  .locator('select')
  .selectOption('manual');
await page.waitForTimeout(300);
await page.fill('#plan-manual-amount-0', '400');
await page.getByRole('button', { name: 'إضافة دفعة' }).click();
await page.fill('#plan-manual-amount-1', '400');
await shot('plan-dialog-manual.png');

// 3-ج) قوالب الخطط (2.15.0 §5): الحوار معبأ من «تقسيط 12 شهراً»
// (النوع والفاصل والعدد تتعبى أمامه)، ثم نافذة الإدارة بقالب
// البذر الخاص وزر حذفه ونموذج الإنشاء.
await home();
await page.locator('[data-tab="plans"]').click();
await page.getByRole('button', { name: '+ إضافة خطة' }).click();
await page.waitForTimeout(300);
await page
  .locator('.form-select', { hasText: 'القالب (اختياري)' })
  .locator('select')
  .selectOption('builtin-installment-12m');
await page.waitForTimeout(300);
await shot('plan-dialog-template.png');

await page
  .locator('.form-select', { hasText: 'القالب (اختياري)' })
  .locator('select')
  .selectOption('__MANAGE__');
await page.waitForTimeout(300);
await shot('plan-templates-manage.png');

// 4) التقارير الأربعة: بطاقات ReportsScreen بترتيبها المعلن
// شاشة التقارير نفسها (البطاقات الأربع) قبل فتح كل تقرير.
await home();
await page.locator('[data-tab="reports"]').click();
await shot('reports.png');
for (let i = 0; i < 4; i++) {
  await home();
  await page.locator('[data-tab="reports"]').click();
  await page.waitForTimeout(400);
  const label = await page.locator('[role="button"]').nth(i).textContent();
  console.log('تقرير', i, '=', label?.trim());
  await page.locator('[role="button"]').nth(i).click();
  await shot([
    'report-income-expense.png',
    'report-wallet-movement.png',
    'report-transfers.png',
    'report-debts.png',
  ][i]);
}

// 5) سجل الأحداث: الرئيسية ← «عرض الكل» في حركات اليوم
await home();
// 2.26.0: صار في الرئيسية زرا «عرض الكل» (المحافظ وحركات اليوم)، فالنقر
// يُحصر في بطاقة حركات اليوم بعنوانها.
await page.locator('.main-card', { hasText: 'حركات اليوم' }).getByRole('button', { name: /عرض الكل/ }).click();
await shot('event-log.png');

// 5-ج) وضع الفاتورة متعددة البنود (2.22.0 §6): فتح نافذة الحركة
// وتفعيل الوضع وتعبئة 3 بنود تجمع 150.00 والشريط أخضر.
await home();
await page.getByRole('button', { name: /إضافة حركة/ }).first().click();
await page.waitForTimeout(500);
await page.locator('.tx-split-toggle input[type="checkbox"]').check();
await page.waitForTimeout(300);
await page.locator('#tx-split-total').fill('150');
await page.locator('#tx-split-amount-0').fill('70');
await page.locator('#tx-split-amount-1').fill('50');
// بند ثالث
await page.getByRole('button', { name: /إضافة بند/ }).click();
await page.waitForTimeout(200);
await page.locator('#tx-split-amount-2').fill('30');
await page.waitForTimeout(400);
await shot('split-invoice.png');
await page.keyboard.press('Escape');

// 5-ب) التكرارات (2.17.0 §4): من سجل الأحداث ← مدخل «التكرارات»،
// والقاعدة المبذورة «راتب شهري» بملخصها و«التالي» وتمويلها الآلي.
await home();
// 2.26.0: صار في الرئيسية زرا «عرض الكل» (المحافظ وحركات اليوم)، فالنقر
// يُحصر في بطاقة حركات اليوم بعنوانها.
await page.locator('.main-card', { hasText: 'حركات اليوم' }).getByRole('button', { name: /عرض الكل/ }).click();
await page.waitForTimeout(300);
await page.locator('.recurring-entry').click();
await page.waitForTimeout(300);
await shot('recurring.png');

// 6) الميزانية الشهرية: تبويبها في الشريط السفلي (2.25.0)
await home();
await page.locator('[data-tab="budget"]').click();
await shot('budget.png');

// 7) البحث بالكلمة (ع4.1): الرئيسية ← أيقونة البحث في الشريط العلوي
// (2.25.0) ← استعلام «احمد» بلا همزة — يبرز التطبيع العربي المعلن
// في المواصفة §4.
await home();
await page.locator('.top-bar-search').click();
await page.locator('.search-input').fill('احمد');
await page.waitForTimeout(600);
await shot('search.png');

// الإعدادات (ع7 — مواصفة 2.13.0 §6): أيقونة الترس في الشريط العلوي
// (2.25.0 — كانت تبويباً أول الشريط السفلي) بمنتقي اللغة المميّز
// بتغطية الإنجليزية الكاملة.
await home();
await page.locator('.top-bar-settings').click();
await page.waitForTimeout(700);
// أقسام الوسوم وتذكير الديون بعد قفل التطبيق — أسفل الشاشة الأولى؛
// تمرير الصفحة حتى تقع المنطقة في الإطار (فحص عيني من 2.21.0).
const scrolled = await page.evaluate(() => {
  const labels = Array.from(
    document.querySelectorAll('.settings-field-label'),
  );
  const target = labels.find((el) =>
    el.textContent?.includes('تذكير الديون'),
  );
  if (!target) return false;
  target.scrollIntoView({ block: 'center' });
  return true;
});
console.log('هدف التمرير موجود:', scrolled);
await page.waitForTimeout(400);
await shot('settings.png');

// 8) شاشة القفل (أخيراً): تفعيل القفل برقم ثم إعادة تحميل، ثم التعطيل
await page.evaluate(async () => {
  const lock = await import('/src/services/appLockService.ts');
  await lock.setupAppLock('1234');
});
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
await shot('lock.png');
await page.evaluate(async () => {
  const lock = await import('/src/services/appLockService.ts');
  await lock.disableAppLock();
});

await browser.close();

// تحقق أن الملفات صُدرة بلا فراغات (بحجم فقط هنا؛ الفحص الكمي خارجياً)
console.log('اكتمل توليد اللقطات في', OUT);
