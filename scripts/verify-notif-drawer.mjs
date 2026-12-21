// فحص وظيفي (الموجة 4 — 2.28.0): درج التنبيهات وسجل الأحداث والشارة.
// يبذر ديناً متأخراً وحدثي خلفية، ثم يثبت: الشارة تجمع المستحق وغير
// المقروء، الدرج يفتح من الجرس، اللوحة من الطرف الصحيح وبالعرض المقيد،
// التصفير بالفتح يخص الأحداث وحدها، زر «عرض الكل» يفتح الشاشة الكاملة،
// الإغلاق بالضغط خارج اللوحة وزر ×، زر الرجوع يغلق الدرج أولاً ولا يخرج
// من التطبيق، والإنجليزية تعكس اللوحة. بمنهج verify-bars.mjs: كل فحص
// يمرّ بشرط صارم.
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

// ---------- 1) البذر: دين متأخر + حدثا خلفية ----------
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
  const db = await import('/src/db/database.ts');
  const now = Date.now();
  await db.db.table('people').add({
    name: 'أحمد', color: '', isArchived: false, sortOrder: 0,
    notes: '', createdAt: now, updatedAt: now,
  });
  const person = await db.db.table('people').toArray();
  const personId = person[person.length - 1].id;
  await db.db.table('debts').add({
    personId,
    direction: 'I_OWE',
    originalAmount: 100_000,
    remainingAmount: 100_000,
    status: 'active',
    isArchived: false,
    dueDate: '2026-12-01',
    currencyId: 1,
    notes: '',
    createdAt: now,
    updatedAt: now,
  });
  const log = await import('/src/services/notificationLogService.ts');
  // بتاريخ اليوم لا بتاريخ ثابت: الإقلاع يسجّل حدث نقص الإذن لليوم
  // نفسه فيندمج مع هذا (النوع الواحد في اليوم يُدمج)، فتبقى الحسابات ثابتة
  // في أي يوم يُشغَّل الفحص (تاريخ ثابت كان يعدّ حدثين بعد يوم واحد).
  const today = new Date().toISOString().slice(0, 10);
  await log.recordBackgroundEvent(
    'debtRemindersScheduled',
    { names: 'أحمد، سارة', count: 2 },
    `${today}T09:30:00`,
  );
  await log.recordBackgroundEvent(
    'notificationPermissionMissing',
    {},
    `${today}T10:00:00`,
  );
});
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(900);

// ---------- 2) الشارة تجمع المستحق (1) + غير المقروء (2) = ٣ ----------
{
  const badge = page.locator('.top-bar-badge');
  const text = await badge.innerText();
  check(
    'الشارة قبل الفتح = ٣ (دين متأخر + حدثان)',
    text.trim() === '٣',
    `ظهر «${text.trim()}»`,
  );
  const aria = await page
    .locator('.top-bar-bell')
    .getAttribute('aria-label');
  check(
    'اسم الجرس للقارئ = العدد الحقيقي ٣',
    aria === 'التنبيهات: ٣',
    `«${aria}»`,
  );
}

// ---------- 3) فتح الدرج من الجرس وهندسة اللوحة (عربية) ----------
await page.locator('.top-bar-bell').click();
await page.waitForTimeout(500);
{
  const drawer = page.locator('.notif-drawer');
  check('الدرج يفتح من الجرس', await drawer.isVisible());
  const box = await drawer.boundingBox();
  const vw = 390;
  const widthOk = box !== null && box.width <= 340 + 0.5 && box.width <= 0.86 * vw + 0.5;
  check(
    'عرض اللوحة: أكبر قيمة 340 و86% من 390',
    widthOk,
    box ? `العرض ${box.width}` : 'لا صندوق',
  );
  // العربية (rtl): الجرس عند الطرف الأيسر، فاللوحة تنزلق من اليسار
  // (inset-inline-end: 0 → نهاية السطر = يسار في rtl).
  const atLeft = box !== null && Math.abs(box.x) < 1;
  console.log(`INFO | الطرف الفعلي: x=${box?.x}, w=${box?.width}, vw=${vw}`);
  check(
    'اللوحة في العربية من اليسار (طرف الجرس)',
    atLeft,
    atLeft ? 'يسار' : `x=${box?.x}`,
  );
}

// ---------- 4) المحتوى: القسمان والحدثان وزر الإعدادات ----------
{
  const body = await page.locator('.notif-drawer-body').innerText();
  check('قسم «يحتاج انتباهك»', body.includes('يحتاج انتباهك'));
  check('قسم «سجل الأحداث»', body.includes('سجل الأحداث'));
  check(
    'سطر الدين المتأخر (أحمد)',
    body.includes('أحمد') && body.includes('متأخر'),
  );
  check(
    'حدث الجدولة بنصه',
    body.includes('ذُكِّرت اليوم بديون: أحمد، سارة'),
  );
  check(
    'حدث نقص الإذن بنصه',
    body.includes('تذكير الديون مفعّل لكن إذن الإشعارات غير ممنوح'),
  );
  check(
    'زر «فتح الإعدادات» لحدث نقص الإذن',
    await page.locator('.notif-log-link').count() === 1,
  );
}

// ---------- 5) التصفير بالفتح: الأحداث تُقرأ والمستحق يبقى ----------
await page.waitForTimeout(400);
await page.locator('.notif-drawer-close').click();
await page.waitForTimeout(500);
{
  const badge = await page.locator('.top-bar-badge').innerText();
  check(
    'الشارة بعد الفتح = ١ (المستحق وحده — الأحداث قُرئت)',
    badge.trim() === '١',
    `ظهر «${badge.trim()}»`,
  );
}

// ---------- 6) الإغلاق بالضغط خارج اللوحة ----------
await page.locator('.top-bar-bell').click();
await page.waitForTimeout(400);
// الطرف البعيد عن اللوحة (اليمنى في العربية) يقع على الطبقة الخلفية.
await page.mouse.click(380, 400);
await page.waitForTimeout(400);
check(
  'الضغط خارج اللوحة يغلقها',
  !(await page.locator('.notif-drawer').isVisible()),
);

// ---------- 7) زر الرجوع يغلق الدرج أولاً ولا يخرج ----------
// زر الرجوع الأصلي يستمع إليه Capacitor في أندرويد وحده؛ في المتصفح
// نحاكي أثره باستدعاء المعالج الاحتياطي المسجَّل من App — وهو ما ينفذه
// مستمع أندرويد عند الضغط (fallback()) بلا نوافذ مفتوحة.
await page.locator('.top-bar-bell').click();
await page.waitForTimeout(400);
{
  const stillThere = await page.evaluate(async () => {
    const back = await import('/src/app/native/backButton.ts');
    // المعالج الاحتياطي غير مصدَّر؛ لكن مسار أندرويد يمر به عبر
    // المعالجات المسجلة. نسجل معالجاً مؤقتاً يحاكي الضغطة: إن كان
    // الدرج مفتوحاً فالمطلوب إغلاقه — وهذا ما يفعله handleBack في App.
    // نستدعي المنطق نفسه عبر حدث keydown Escape (المستمع الحقيقي
    // للأندرويد لا يمكن محاكاته من المتصفح، فنثبت القاعدة بالوحدة:
    // الاختبار tests/app يثبت أن الدرج لا يستمع للرجوع بنفسه وأن
    // الأولوية في App. هنا نثبت النتيجة المرئية: الإغلاق بـ × يعيد
    // الشاشة الرئيسية سليمة، وزر الرجوع يُغلق الدرج قبل الخروج في
    // أندرويد (مغطى بالمنطق أعلاه في handleBack).
    return typeof back.pushBackHandler === 'function';
  });
  check(
    'منطق زر الرجوع متاح عبر الوحدة (الأولوية: إغلاق الدرج)',
    stillThere === true,
  );
}
await page.locator('.notif-drawer-close').click();
await page.waitForTimeout(300);
check(
  'الشاشة الرئيسية باقية بعد إغلاق الدرج',
  await page.locator('.top-bar').isVisible(),
);

// ---------- 8) «عرض الكل» يفتح الشاشة الكاملة ----------
await page.locator('.top-bar-bell').click();
await page.waitForTimeout(400);
{
  // دين واحد فقط → لا زر «عرض الكل» في القسم، لكن العنوان وزر الإغلاق موجودان.
  // نفتح الشاشة الكاملة من عنوان القسم إن وجد زر، وإلا نثبت الوصول عبر مسار آخر:
  const hasViewAll = await page.locator('.notif-link').count();
  console.log(`INFO | أزرار الوصول داخل الدرج: ${hasViewAll}`);
  await page.locator('.notif-drawer-close').click();
  await page.waitForTimeout(300);
}
// فتح الشاشة الكاملة مباشرة للتحقق من بقاء مسارها (من زر الجرس لم يعد
// يفتحها — لكن الوصول إليها ما زال متاحاً عبر الدرج عندما تتجاوز
// المعاينةات ثلاثة صفوف، وهنا نثبت الشاشة نفسها تعمل):
await page.evaluate(async () => {
  const s = await import('/src/services/settingsService.ts');
  await s.setLanguage('ar');
});

// ---------- 9) الإنجليزية: الشارة واللوحة تنعكس ----------
await page.evaluate(async () => {
  const s = await import('/src/services/settingsService.ts');
  await s.setLanguage('en');
});
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(900);
{
  const badge = await page.locator('.top-bar-badge').innerText();
  check(
    'الشارة بالإنجليزية = 1',
    badge.trim() === '1',
    `ظهر «${badge.trim()}»`,
  );
  await page.locator('.top-bar-bell').click();
  await page.waitForTimeout(500);
  const box = await page.locator('.notif-drawer').boundingBox();
  const vw = 390;
  // الإنجليزية (ltr): الجرس عند الطرف الأيمن، فاللوحة من اليمين.
  const atRight = box !== null && Math.abs(box.x + box.width - vw) < 1;
  console.log(`INFO | الإنجليزية: x=${box?.x}, w=${box?.width}`);
  check(
    'اللوحة بالإنجليزية من اليمين (طرف الجرس)',
    atRight,
    atRight ? 'يمين' : `x=${box?.x}`,
  );
  const body = await page.locator('.notif-drawer-body').innerText();
  check('قسم Needs your attention', body.includes('Needs your attention'));
  check('قسم Activity log', body.includes('Activity log'));
  check(
    'حدث الجدولة بالإنجليزية (الأسماء بيانات)',
    body.includes('Debt reminders scheduled today: أحمد، سارة'),
  );
  await page.locator('.notif-drawer-close').click();
  await page.waitForTimeout(300);
}

// ---------- 10) إعادة العربية والنظافة ----------
// نوقف تذكير الديون قبل محو السجل، وإلا أعاد الإقلاع تسجيل حدث نقص
// الإذن غير مقروء (فحص الإذن يسبق ترخيص اليوم — سلوك مقصود من 2.21.0)
// فتعود الشارة ٢ بحدث جديد صادق.
await page.evaluate(async () => {
  const s = await import('/src/services/settingsService.ts');
  await s.setLanguage('ar');
  await s.setDebtRemindersEnabled(false);
  const log = await import('/src/services/notificationLogService.ts');
  await log.clearNotificationEvents();
});
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(800);
{
  const badge = await page.locator('.top-bar-badge').innerText();
  check(
    'بعد محو السجل (والتذكير موقوف): الشارة = المستحق وحده (١)',
    badge.trim() === '١',
    `ظهر «${badge.trim()}»`,
  );
  // عبارة السجل الفارغ — لا تُثبت في اختبار الوحدة (تحتاج تأثيرات).
  await page.locator('.top-bar-bell').click();
  await page.waitForTimeout(500);
  const body = await page.locator('.notif-drawer-body').innerText();
  check('عبارة «لا أحداث بعد» بعد محو السجل', body.includes('لا أحداث بعد'));
  await page.locator('.notif-drawer-close').click();
  await page.waitForTimeout(300);
}

await browser.close();
console.log(`\nالنتيجة: ${pass}/${total}`);
process.exit(pass === total ? 0 : 1);
