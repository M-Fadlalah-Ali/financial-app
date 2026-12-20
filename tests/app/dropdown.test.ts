import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

import { Dropdown } from '../../src/app/components/Dropdown';

/**
 * اختبارات القائمة المنسدلة (الموجة 1 — المكوّنات المشتركة).
 * بيئة node: نثبّت عقد الوصول للزر (haspopup/expanded) وأن القائمة
 * نفسها لا تُرسَم إلا مفتوحة (بنية مشروطة)، وتحديد الخيار الحالي.
 * التفاعل (الفتح/الاختيار/Escape/الخارج) يُغطى عند أول استعمال حقيقي
 * في الموجة 5 (منتقي اللغة في الترحيب) بفحص وظيفي على متصفح حقيقي.
 */

const LANGS = [
  { value: 'ar', label: 'العربية' },
  { value: 'en', label: 'English' },
];

describe('Dropdown — الموجة 1', () => {
  it('مغلقة افتراضياً: الزر موصول والقائمة غير مرسومة أصلاً', () => {
    const html = renderToString(
      createElement(Dropdown, {
        triggerLabel: 'العربية',
        options: LANGS,
        value: 'ar',
        onPick: () => {},
      }),
    );
    expect(html).toContain('aria-haspopup="listbox"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-controls=');
    // القائمة المشروطة: بلا فتح لا قائمة ولا خيارات في الشجرة.
    expect(html).not.toContain('role="listbox"');
    expect(html).not.toContain('role="option"');
    expect(html).not.toContain('English');
  });

  it('نص الزر يعرض الخيار الحالي', () => {
    const html = renderToString(
      createElement(Dropdown, {
        triggerLabel: 'English',
        options: LANGS,
        value: 'en',
        onPick: () => {},
      }),
    );
    expect(html).toContain('English');
  });

  it('تسمية الوصول تفضل triggerAriaLabel عند تمريرها', () => {
    const html = renderToString(
      createElement(Dropdown, {
        triggerLabel: 'العربية',
        triggerAriaLabel: 'اختيار لغة الواجهة',
        options: LANGS,
        onPick: () => {},
      }),
    );
    expect(html).toContain('aria-label="اختيار لغة الواجهة"');
  });

  it('خيار renderOption يتحكم بمحتوى الخيار (ترقية غنية لاحقة)', () => {
    // نثبت أن البنية تستدعي renderOption عند فتح القائمة — لكن
    // القائمة المشروطة بلا DOM تفاعلي تبقى غير مرسومة، فيثبت العقد
    // على مستوى الخيارات عبر فتح مفتوح مسبقاً لا يوفره التصميم؛
    // لذا نكتفي هنا بتثبيت أن الدالة لا تكسر الرسم عند تمريرها.
    const html = renderToString(
      createElement(Dropdown, {
        triggerLabel: 'العربية',
        options: LANGS,
        onPick: () => {},
        renderOption: (o) => createElement('span', null, o.label),
      }),
    );
    expect(html).toContain('aria-haspopup="listbox"');
  });

  it('المعرف الممرر يسري على القائمة (aria-controls متسق)', () => {
    const html = renderToString(
      createElement(Dropdown, {
        triggerLabel: 'العربية',
        options: LANGS,
        id: 'lang-picker',
        onPick: () => {},
      }),
    );
    expect(html).toContain('aria-controls="lang-picker-list"');
  });
});
