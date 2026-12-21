import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

// بيئة node بلا استعلام حي: لغة العرض والنصوص الحية تُقرآن من متغير
// الذاكرة الذي يضبطه setCurrentLanguage — كما في onboardingLanguage.test.ts
vi.mock('../../src/app/i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/app/i18n')>();
  return {
    ...actual,
    useLanguage: () => actual.getCurrentLanguage(),
    useT: () => (key: string, params?: Record<string, string | number>) =>
      actual.tParams(key, params ?? {}, actual.getCurrentLanguage()),
  };
});

import { CurrencyCatalogModal } from '../../src/app/components/CurrencyCatalogModal';
import { CurrencyDialog } from '../../src/app/components/CurrencyDialog';
import { CURRENCY_CATALOG } from '../../src/domain/currencyCatalog';
import type { Currency } from '../../src/db/types';
import { setCurrentLanguage, t } from '../../src/app/i18n';

/**
 * قائمة العملات الجاهزة المشتركة (2.30.0 — بأمر المالك: «شاشة الترحيب
 * فيها قائمة للعملات، أريد مشاركتها مع شاشة إضافة عملة جديدة»).
 *
 * المكوّن CurrencyCatalogModal هو القائمة نفسها (بحث وتجميع وصفوف)،
 * وكل شاشة تحتفظ بزر فتحها الخاص. بيئة node: نصوص المفاتيح الجديدة
 * باللغتين، رسم القائمة مفتوحة ومغلقة، زر القائمة في نافذة إضافة
 * عملة (في الإضافة وحدها)، وحراس على ألا تنفصل القائمة عن الشاشتين
 * ولا أسماء أصنافها عن أنماطها.
 */

const APP = join(__dirname, '../../src/app');
const read = (rel: string) => readFileSync(join(APP, rel), 'utf8');

const renderCatalog = (open: boolean, title: string) =>
  renderToString(
    createElement(CurrencyCatalogModal, {
      open,
      title,
      onPick: () => {},
      onClose: () => {},
    }),
  );

const count = (html: string, needle: string) => html.split(needle).length - 1;

const existing: Currency = {
  id: 1,
  name: 'ريال سعودي',
  code: 'SAR',
  symbol: 'ر.س',
  fractionName: 'هللة',
  decimalPlaces: 2,
  isArchived: false,
  isPrimary: true,
  sortOrder: 1,
  createdAt: 1,
  updatedAt: 1,
};

afterEach(() => {
  setCurrentLanguage('ar');
});

describe('قائمة العملات المشتركة — المفاتيح الجديدة', () => {
  it('بالعربية: دعوة إلى القائمة، زر، إرشاد، وعنوان النافذة', () => {
    setCurrentLanguage('ar');
    expect(t('currency.pickFromList')).toBe('من قائمة العملات الجاهزة');
    expect(t('currency.pickFromListBtn')).toBe('اختر عملة…');
    expect(t('currency.pickHint')).toBe(
      'اختيار عملة يملأ اسمها وكودها ورمزها وعدد كسورها، وتستطيع تعديل أيٍّ منها بعدها.',
    );
    expect(t('currency.chooseFromList')).toBe('اختيار عملة من القائمة');
  });

  it('بالإنجليزية: النصوص نفسها', () => {
    setCurrentLanguage('en');
    expect(t('currency.pickFromList')).toBe('From the ready-made list');
    expect(t('currency.pickFromListBtn')).toBe('Choose a currency…');
    expect(t('currency.pickHint')).toBe(
      'Picking a currency fills its name, code, symbol and decimals — you can edit any of them afterwards.',
    );
    expect(t('currency.chooseFromList')).toBe('Choose a currency from the list');
  });

  it('العنوان يبقى مستقلاً عن الشاشة: ترحيب ونافذة عملة بعنوانين مختلفين', () => {
    setCurrentLanguage('ar');
    expect(t('currency.choosePrimary')).not.toBe(t('currency.chooseFromList'));
    expect(t('currency.choosePrimary')).toBe('اختيار العملة الرئيسية');
  });
});

describe('قائمة العملات المشتركة — الرسم', () => {
  it('مفتوحة بالعربية: العنوان الممرَّر، حقل البحث، عناوين المجموعات، وصف بعدد العملات', () => {
    setCurrentLanguage('ar');
    const html = renderCatalog(true, t('currency.chooseFromList'));

    expect(html).toContain('<h2 class="modal-title">اختيار عملة من القائمة</h2>');
    expect(html).toContain('class="onb-search"');
    expect(html).toContain('placeholder="ابحث باسم العملة أو الدولة أو الرمز…"');
    expect(html).toContain('class="onb-currency-group-title">الأكثر استخداماً<');
    expect(html).toContain('class="onb-currency-group-title">العملات العربية<');
    expect(html).toContain('class="onb-currency-group-title">دول أخرى<');
    // قبل البحث: صف واحد لكل عملة في الدليل، بلا عنوان «نتائج البحث»
    expect(count(html, 'class="onb-currency-row"')).toBe(CURRENCY_CATALOG.length);
    expect(html).not.toContain('نتائج البحث');
    expect(html).not.toContain('لا نتائج مطابقة');
    // الصف يحمل الاسم والرمز معاً
    expect(html).toContain('<span class="onb-currency-name">الليرة السورية</span><span class="onb-currency-code">SYP</span>');
    // الذيل: «إلغاء» وحدها
    expect(html).toContain('>إلغاء</button>');
    expect(html).not.toContain('>تأكيد</button>');
  });

  it('العنوان يُطبع كما مُرِّر (الترحيب يمرّر عنوان العملة الرئيسية)', () => {
    setCurrentLanguage('ar');
    const html = renderCatalog(true, t('currency.choosePrimary'));
    expect(html).toContain(
      '<h2 class="modal-title">اختيار العملة الرئيسية</h2>',
    );
  });

  it('مغلقة: لا تُرسم ولا يبقى منها شيء', () => {
    setCurrentLanguage('ar');
    expect(renderCatalog(false, t('currency.chooseFromList'))).toBe('');
  });

  it('بالإنجليزية: حقل البحث وعناوين المجموعات وزر الإغلاق بالإنجليزية', () => {
    setCurrentLanguage('en');
    const html = renderCatalog(true, t('currency.chooseFromList'));

    expect(html).toContain(
      '<h2 class="modal-title">Choose a currency from the list</h2>',
    );
    expect(html).toContain(
      'placeholder="Search by currency name, country, or symbol…"',
    );
    expect(html).toContain('class="onb-currency-group-title">Most used<');
    expect(html).toContain('class="onb-currency-group-title">Arabic currencies<');
    expect(html).toContain('class="onb-currency-group-title">Other countries<');
    expect(html).toContain('>Cancel</button>');
    expect(count(html, 'class="onb-currency-row"')).toBe(CURRENCY_CATALOG.length);
  });

  it('الدليل يغطي المجموعات الثلاث (شرط صحة فحص العناوين)', () => {
    const groups = new Set(CURRENCY_CATALOG.map((c) => c.group));
    expect([...groups].sort()).toEqual(['arabic', 'pinned', 'world']);
  });
});

describe('نافذة إضافة عملة — زر فتح القائمة', () => {
  const renderDialog = (currency: Currency | null) =>
    renderToString(createElement(CurrencyDialog, { open: true, currency, onClose: () => {} }));

  it('في الإضافة: العنوان «من قائمة العملات الجاهزة»، الزر «اختر عملة…»، والإرشاد', () => {
    setCurrentLanguage('ar');
    const html = renderDialog(null);

    expect(html).toContain('<h2 class="modal-title">+ إضافة عملة</h2>');
    expect(html).toContain('for="cur-pick"');
    expect(html).toContain('من قائمة العملات الجاهزة');
    expect(html).toMatch(/<button[^>]*id="cur-pick"[^>]*>اختر عملة…<\/button>/);
    expect(html).toContain(
      'اختيار عملة يملأ اسمها وكودها ورمزها وعدد كسورها، وتستطيع تعديل أيٍّ منها بعدها.',
    );
    // الحقول الأربعة التي تُملأ من القائمة باقية قابلة للكتابة
    expect(html).toContain('id="cur-name"');
    expect(html).toContain('id="cur-code"');
    expect(html).toContain('id="cur-symbol"');
    expect(html).toContain('id="cur-decimals"');
  });

  it('في التعديل: لا زر للقائمة ولا إرشاد (كود العملة لا يُعدَّل)', () => {
    setCurrentLanguage('ar');
    const html = renderDialog(existing);

    expect(html).toContain('<h2 class="modal-title">تعديل عملة</h2>');
    expect(html).not.toContain('cur-pick');
    expect(html).not.toContain('من قائمة العملات الجاهزة');
    expect(html).not.toContain('id="cur-code"');
  });

  it('بالإنجليزية: الزر والإرشاد بالإنجليزية', () => {
    setCurrentLanguage('en');
    const html = renderDialog(null);

    expect(html).toContain('From the ready-made list');
    expect(html).toMatch(/<button[^>]*id="cur-pick"[^>]*>Choose a currency…<\/button>/);
    expect(html).toContain('you can edit any of them afterwards.');
  });

  it('اختيار عملة يملأ الاسم والكود والرمز والكسور ويمسح الخطأ السابق', () => {
    const src = read('components/CurrencyDialog.tsx');
    const start = src.indexOf('<CurrencyCatalogModal');
    const block = src.slice(start, src.indexOf('/>', start));
    expect(block).toContain('open={!editing && pickerOpen}');
    expect(block).toContain("title={t('currency.chooseFromList')}");
    expect(block).toContain('setName(c.name)');
    expect(block).toContain('setCode(c.code)');
    expect(block).toContain("setSymbol(c.symbol ?? '')");
    expect(block).toContain('setDecimalPlaces(c.decimalPlaces)');
    expect(block).toContain('setError(null)');
    expect(block).toContain('setPickerOpen(false)');
    // تُغلق النافذة المنبثقة مع إغلاق نافذة العملة: لا تبقى معلّقة فوق الرئيسية
    expect(src).toMatch(/if \(!open\) \{\s*setPickerOpen\(false\);\s*return;\s*\}/);
  });
});

describe('قائمة العملات المشتركة — الحراس', () => {
  it('القائمة نفسها في مكوّن واحد، وتستعملها شاشتان فقط: الترحيب ونافذة العملة', () => {
    const users = ['screens/OnboardingScreen.tsx', 'components/CurrencyDialog.tsx'];
    const files = ['components/CurrencyCatalogModal.tsx', ...users];
    for (const rel of users) {
      expect(read(rel)).toContain("import { CurrencyCatalogModal } from");
    }
    // لا شاشة ثالثة رسمت القائمة بنفسها
    const all = [
      ...read('screens/OnboardingScreen.tsx'),
    ].length;
    expect(all).toBeGreaterThan(0);
    expect(read('screens/OnboardingScreen.tsx')).not.toContain('onb-currency-list');
    expect(read('screens/OnboardingScreen.tsx')).not.toContain('searchCatalogCurrencies');
    expect(read('screens/OnboardingScreen.tsx')).not.toContain('useMemo');
    expect(read('components/CurrencyDialog.tsx')).not.toContain('onb-currency-list');
    expect(files.filter((rel) => read(rel).includes('<CurrencyCatalogModal'))).toEqual(users);
  });

  it('كل صنف onb-* في المكوّن له نمط في onboarding.css (الأنماط تبقى مع القائمة)', () => {
    const src = read('components/CurrencyCatalogModal.tsx');
    const css = read('styles/onboarding.css');
    const used = new Set([...src.matchAll(/className="(onb-[a-z-]+)"/g)].map((m) => m[1]));
    expect(used.size).toBeGreaterThan(5);
    // صنفان بلا نمط أصلاً (حاويات بنيوية تعتمد على أبنائها): لا يُطلب لهما قاعدة
    const unstyled = new Set(['onb-currency-group', 'onb-currency-name']);
    for (const cls of used) {
      if (unstyled.has(cls)) continue;
      expect(css, cls).toContain(`.${cls}`);
    }
    for (const cls of unstyled) expect(used.has(cls)).toBe(true);
  });

  it('المكوّن يحمّل أنماط القائمة بنفسه (نافذة العملة لا تحمّل onboarding.css)', () => {
    expect(read('components/CurrencyCatalogModal.tsx')).toContain(
      "import '../styles/onboarding.css';",
    );
    expect(read('components/CurrencyDialog.tsx')).not.toContain('onboarding.css');
  });

  it('إرشاد القائمة له نمطه في modal.css', () => {
    expect(read('styles/modal.css')).toContain('.form-select-hint {');
    expect(read('components/CurrencyDialog.tsx')).toContain(
      'className="form-select-hint"',
    );
  });
});
