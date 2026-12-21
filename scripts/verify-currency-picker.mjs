// فحص وظيفي (2.30.0 — البند 6): قائمة العملات الجاهزة المشتركة.
// بأمر المالك: «شاشة الترحيب فيها قائمة للعملات، أريد مشاركتها مع شاشة
// إضافة عملة جديدة». يثبت أن القائمة ما زالت تعمل في الترحيب بعد فصلها
// في مكوّن، وأنها صارت تعمل في نافذة إضافة عملة: الزر يفتحها فوق
// النافذة، والاختيار يملأ الاسم والكود والرمز والكسور، وتبقى الحقول
// قابلة للتعديل، ويُحفظ ما عُدِّل. وأن التعديل على عملة قائمة لا يعرض
// الزر (الكود لا يُعدَّل). بمنهج verify-bars.mjs: كل فحص بشرط صارم.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.APP_URL ?? 'http://localhost:5173';
const SHOTS = '/home/z/my-project/logs/qa-currency-picker';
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
/** ok شرط ناجح إذا كان true حصراً؛ detail نص يُطبع للتوثيق فقط. */
const check = (k, ok, detail = '') => {
  total++;
  if (ok === true) pass++;
  console.log(
    `${ok === true ? 'PASS' : 'FAIL'} | ${k}${detail ? `: ${detail}` : ''}`,
  );
};

const CATALOG_COUNT = await page
  .goto(BASE, { waitUntil: 'networkidle' })
  .then(async () => {
    const mod = await page.evaluate(async () => {
      const cat = await import('/src/domain/currencyCatalog.ts');
      return cat.CURRENCY_CATALOG.length;
    });
    return mod;
  });
await page.waitForTimeout(800);

const overlayCount = () => page.locator('.modal-overlay').count();
const lastOverlay = () => page.locator('.modal-overlay').last();
const pickState = () =>
  page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    return {
      title: [...document.querySelectorAll('.modal-title')].map((e) => e.textContent ?? ''),
      search: q('.onb-search')?.getAttribute('placeholder') ?? '',
      query: q('.onb-search')?.value ?? '',
      groups: [...document.querySelectorAll('.onb-currency-group-title')].map(
        (e) => e.textContent ?? '',
      ),
      rows: document.querySelectorAll('.onb-currency-row').length,
      empty: q('.onb-currency-empty')?.textContent ?? '',
      buttons: [...document.querySelectorAll('.modal-footer .modal-btn')].map(
        (e) => e.textContent ?? '',
      ),
    };
  });

// ---------- 1) الترحيب: القائمة بعد فصلها في المكوّن ----------
check('الترحيب ظاهر (قاعدة بيانات جديدة)', (await page.locator('#onb-currency').count()) === 1);
await page.locator('#onb-currency').click();
await page.waitForTimeout(400);
{
  const st = await pickState();
  check('الترحيب: عنوان القائمة «اختيار العملة الرئيسية»',
    st.title.join('|') === 'اختيار العملة الرئيسية', st.title.join('|'));
  check('الترحيب: حقل البحث بعنوانه', st.search === 'ابحث باسم العملة أو الدولة أو الرمز…', st.search);
  check('الترحيب: عناوين المجموعات الثلاثة',
    st.groups.join('|') === 'الأكثر استخداماً|العملات العربية|دول أخرى', st.groups.join('|'));
  check('الترحيب: عدد الصفوف يساوي عدد عملات الدليل', st.rows === CATALOG_COUNT,
    `${st.rows}/${CATALOG_COUNT}`);
  check('الترحيب: الذيل «إلغاء» وحدها', st.buttons.join('|') === 'إلغاء', st.buttons.join('|'));
  await page.screenshot({ path: `${SHOTS}/01-onboarding-list.png` });
}
await lastOverlay().locator('.modal-btn.secondary').click();
await page.waitForTimeout(300);
check('الترحيب: «إلغاء» تُغلق القائمة وتبقي الترحيب', (await overlayCount()) === 0);
await page.locator('#onb-currency').click();
await page.waitForTimeout(300);
await page.locator('.onb-search').fill('كويت');
await page.waitForTimeout(200);
{
  const st = await pickState();
  check('الترحيب: البحث يعرض عنوان «نتائج البحث» وصفاً واحداً',
    st.groups.join('|') === 'نتائج البحث' && st.rows === 1, `${st.groups.join('|')} rows=${st.rows}`);
}
await page.locator('.onb-search').fill('zzzz');
await page.waitForTimeout(200);
check('الترحيب: بلا تطابق تظهر «لا نتائج مطابقة.»',
  (await page.locator('.onb-currency-empty').textContent())?.trim() === 'لا نتائج مطابقة.' &&
    (await page.locator('.onb-currency-row').count()) === 0);
await lastOverlay().locator('.modal-btn.secondary').click();
await page.waitForTimeout(300);
await page.locator('#onb-currency').click();
await page.waitForTimeout(300);
check('الترحيب: إعادة الفتح تبدأ ببحث فارغ', (await page.locator('.onb-search').inputValue()) === '');
await page.locator('.onb-currency-row', { hasText: 'SAR' }).first().click();
await page.waitForTimeout(300);
check('الترحيب: اختيار SAR يغلق القائمة ويُظهر الرمز في الزر',
  (await overlayCount()) === 0 &&
    ((await page.locator('#onb-currency').textContent()) ?? '').includes('SAR'),
  (await page.locator('#onb-currency').textContent()) ?? '');

// إتمام الترحيب من الواجهة للوصول إلى التطبيق
await page.locator('#onb-first-day').selectOption('0');
await page.locator('.onb-start').click();
await page.waitForTimeout(1200);
check('بعد الترحيب: الرئيسية ظاهرة', (await page.locator('.main-card-view-all').count()) > 0);

// ---------- 2) نافذة إضافة عملة: الزر يفتح القائمة المشتركة ----------
const openCurrenciesTab = async () => {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await page.locator('.top-bar-settings').click();
  await page.waitForTimeout(500);
  await page.locator('.settings-tab').nth(2).click();
  await page.waitForTimeout(400);
};
const dialogState = () =>
  page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    return {
      title: q('.modal-title')?.textContent ?? '',
      pickLabel: document.querySelector('label[for="cur-pick"]')?.textContent ?? '',
      pickBtn: q('#cur-pick')?.textContent ?? '',
      hint: q('.form-select-hint')?.textContent ?? '',
      name: q('#cur-name')?.value ?? null,
      code: q('#cur-code')?.value ?? null,
      symbol: q('#cur-symbol')?.value ?? null,
      decimals: q('#cur-decimals')?.value ?? null,
      codeField: q('#cur-code') !== null,
    };
  });

await openCurrenciesTab();
await page.locator('.settings-floating-add').click();
await page.waitForTimeout(400);
{
  const st = await dialogState();
  check('نافذة الإضافة: العنوان «+ إضافة عملة»', st.title === '+ إضافة عملة', st.title);
  check('نافذة الإضافة: عنوان القائمة «من قائمة العملات الجاهزة»',
    st.pickLabel === 'من قائمة العملات الجاهزة', st.pickLabel);
  check('نافذة الإضافة: الزر «اختر عملة…»', st.pickBtn === 'اختر عملة…', st.pickBtn);
  check('نافذة الإضافة: الإرشاد تحت الزر',
    st.hint ===
      'اختيار عملة يملأ اسمها وكودها ورمزها وعدد كسورها، وتستطيع تعديل أيٍّ منها بعدها.',
    st.hint);
  check('نافذة الإضافة: الحقول فارغة قبل الاختيار',
    st.name === '' && st.code === '' && st.symbol === '' && st.decimals === '2',
    `${st.name}/${st.code}/${st.symbol}/${st.decimals}`);
  const labelBox = await page.locator('label[for="cur-pick"]').boundingBox();
  const btnBox = await page.locator('#cur-pick').boundingBox();
  const hintBox = await page.locator('.form-select-hint').boundingBox();
  const nameBox = await page.locator('#cur-name').boundingBox();
  check('نافذة الإضافة: ترتيب العناصر عنوان ← زر ← إرشاد ← حقل الاسم',
    !!labelBox && !!btnBox && !!hintBox && !!nameBox &&
      labelBox.y < btnBox.y && btnBox.y < hintBox.y && hintBox.y < nameBox.y,
    `label.y=${labelBox?.y} btn.y=${btnBox?.y} hint.y=${hintBox?.y} name.y=${nameBox?.y}`);
  check('نافذة الإضافة: الزر بعرض الحقول نفسه',
    !!btnBox && Math.abs(btnBox.width - nameBox.width) < 2,
    `btn.w=${btnBox?.width} name.w=${nameBox?.width}`);
  await page.screenshot({ path: `${SHOTS}/02-add-currency-dialog.png` });
}

await page.locator('#cur-pick').click();
await page.waitForTimeout(400);
{
  const st = await pickState();
  check('القائمة فوق النافذة: نافذتان متراكبتان', (await overlayCount()) === 2,
    `${await overlayCount()}`);
  check('القائمة في النافذة: عنوانها «اختيار عملة من القائمة»',
    st.title.at(-1) === 'اختيار عملة من القائمة', st.title.join('|'));
  check('القائمة في النافذة: البحث والمجموعات الثلاثة',
    st.search === 'ابحث باسم العملة أو الدولة أو الرمز…' &&
      st.groups.join('|') === 'الأكثر استخداماً|العملات العربية|دول أخرى',
    `${st.search} / ${st.groups.join('|')}`);
  check('القائمة في النافذة: كل صفوف الدليل', st.rows === CATALOG_COUNT, `${st.rows}/${CATALOG_COUNT}`);
  check('القائمة في النافذة: ذيلها «إلغاء» وحدها فوق ذيل نافذة العملة',
    (await lastOverlay().locator('.modal-footer .modal-btn').allTextContents()).join('|') === 'إلغاء' &&
      st.buttons.join('|') === 'حفظ|إلغاء|إلغاء',
    st.buttons.join('|'));
  const topBox = await page.locator('.onb-currency-row').first().boundingBox();
  const dialogBox = await page.locator('#cur-pick').boundingBox();
  check('القائمة في النافذة: الصفوف مرسومة داخل الشاشة', !!topBox && topBox.y > 0 && topBox.y < 844,
    `firstRow.y=${topBox?.y} (زر الاختيار y=${dialogBox?.y})`);
  await page.screenshot({ path: `${SHOTS}/03-picker-over-dialog.png` });
}
await page.locator('.onb-currency-row', { hasText: 'KWD' }).first().click();
await page.waitForTimeout(400);
{
  const st = await dialogState();
  check('اختيار KWD: القائمة أُغلقت وبقيت نافذة العملة', (await overlayCount()) === 1,
    `${await overlayCount()}`);
  check('اختيار KWD: الاسم والكود والرمز مُلئت',
    st.name === 'الدينار الكويتي' && st.code === 'KWD' && st.symbol === 'د.ك',
    `${st.name}/${st.code}/${st.symbol}`);
  check('اختيار KWD: الكسور 3', st.decimals === '3', String(st.decimals));
  check('اختيار KWD: زر القائمة باقٍ والحقلان قابلان للكتابة',
    await page.locator('#cur-pick').isEnabled() &&
      await page.locator('#cur-name').isEditable() &&
      await page.locator('#cur-code').isEditable());
  await page.screenshot({ path: `${SHOTS}/04-after-pick-kwd.png` });
}

// الحقول تُعدَّل بعد الملء ويُحفظ المعدَّل
await page.locator('#cur-name').fill('دينار كويتي معدّل');
await page.locator('#cur-symbol').fill('KD');
await page.locator('#cur-decimals').selectOption('2');
await page.locator('.modal-footer .modal-btn.primary').click();
await page.waitForTimeout(600);
{
  const saved = await page.evaluate(async () => {
    const cur = await import('/src/services/currencyService.ts');
    const list = await cur.listCurrencies();
    const kwd = list.find((c) => c.code === 'KWD');
    return kwd
      ? { name: kwd.name, symbol: kwd.symbol, decimals: kwd.decimalPlaces }
      : null;
  });
  check('الحفظ: العملة KWD في القاعدة بالاسم والرمز والكسور المعدّلة',
    saved !== null && saved.name === 'دينار كويتي معدّل' && saved.symbol === 'KD' &&
      saved.decimals === 2,
    JSON.stringify(saved));
  check('الحفظ: النافذة أُغلقت', (await overlayCount()) === 0);
  check('الحفظ: العملة ظاهرة في قائمة العملات',
    (await page.locator('.settings-row', { hasText: 'KWD' }).count()) === 1);
}

// ---------- 3) بلا تطابق، وإلغاء، والبحث يبدأ من جديد ----------
await page.locator('.settings-floating-add').click();
await page.waitForTimeout(400);
await page.locator('#cur-pick').click();
await page.waitForTimeout(400);
await page.locator('.onb-search').fill('zzzz');
await page.waitForTimeout(200);
check('النافذة: بلا تطابق تظهر «لا نتائج مطابقة.»',
  (await page.locator('.onb-currency-empty').textContent())?.trim() === 'لا نتائج مطابقة.');
await lastOverlay().locator('.modal-btn.secondary').click();
await page.waitForTimeout(300);
check('النافذة: «إلغاء» القائمة تُبقي نافذة العملة مفتوحة', (await overlayCount()) === 1);
await page.locator('#cur-pick').click();
await page.waitForTimeout(300);
check('النافذة: إعادة الفتح تبدأ ببحث فارغ', (await page.locator('.onb-search').inputValue()) === '');
await lastOverlay().locator('.modal-btn.secondary').click();
await page.waitForTimeout(300);
await page.locator('.modal-footer .modal-btn.secondary').click();
await page.waitForTimeout(300);
check('النافذة: «إلغاء» نافذة العملة تُغلقها', (await overlayCount()) === 0);
check('النافذة: لم تُضف عملة بعد «إلغاء»',
  (await page.evaluate(async () => {
    const cur = await import('/src/services/currencyService.ts');
    return (await cur.listCurrencies()).length;
  })) === 2);

// ---------- 4) التعديل على عملة قائمة: لا زر للقائمة ----------
await page.locator('.settings-row', { hasText: 'KWD' }).click();
await page.waitForTimeout(400);
{
  const st = await dialogState();
  check('التعديل: العنوان «تعديل عملة»', st.title === 'تعديل عملة', st.title);
  check('التعديل: لا زر قائمة ولا إرشاد ولا حقل كود',
    (await page.locator('#cur-pick').count()) === 0 &&
      (await page.locator('.form-select-hint').count()) === 0 && st.codeField === false);
  check('التعديل: الاسم المحفوظ ظاهر', st.name === 'دينار كويتي معدّل', String(st.name));
  await page.locator('.modal-footer .modal-btn.secondary').click();
  await page.waitForTimeout(300);
}

// ---------- 5) الإنجليزية ----------
await page.evaluate(async () => {
  const s = await import('/src/services/settingsService.ts');
  await s.setLanguage('en');
});
await openCurrenciesTab();
await page.locator('.settings-floating-add').click();
await page.waitForTimeout(400);
{
  const st = await dialogState();
  check('الإنجليزية: عنوان النافذة والزر والإرشاد',
    st.title === '+ Add currency' && st.pickLabel === 'From the ready-made list' &&
      st.pickBtn === 'Choose a currency…' &&
      st.hint === 'Picking a currency fills its name, code, symbol and decimals — you can edit any of them afterwards.',
    `${st.title} / ${st.pickLabel} / ${st.pickBtn}`);
  await page.locator('#cur-pick').click();
  await page.waitForTimeout(400);
  const ps = await pickState();
  // الذيل يُقرأ من النافذة العليا وحدها: نافذة العملة تحتها لها ذيلها (Save|Cancel)
  const topButtons = await lastOverlay()
    .locator('.modal-footer .modal-btn')
    .allTextContents();
  check('الإنجليزية: عنوان القائمة والبحث والمجموعات و«Cancel»',
    ps.title.at(-1) === 'Choose a currency from the list' &&
      ps.search === 'Search by currency name, country, or symbol…' &&
      ps.groups.join('|') === 'Most used|Arabic currencies|Other countries' &&
      topButtons.join('|') === 'Cancel',
    `${ps.title.at(-1)} / ${ps.groups.join('|')} / ${topButtons.join('|')}`);
  await page.screenshot({ path: `${SHOTS}/05-english-picker.png` });
  await lastOverlay().locator('.modal-btn.secondary').click();
  await page.waitForTimeout(300);
  await page.locator('.modal-footer .modal-btn.secondary').click();
  await page.waitForTimeout(300);
}
await page.evaluate(async () => {
  const s = await import('/src/services/settingsService.ts');
  await s.setLanguage('ar');
});
await browser.close();

console.log(`النتيجة: ${pass}/${total}`);
if (pass !== total) process.exit(1);
