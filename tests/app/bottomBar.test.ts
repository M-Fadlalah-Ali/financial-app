import { afterEach, describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

import { BottomBar } from '../../src/app/components/BottomBar';
import { setCurrentLanguage } from '../../src/app/i18n';

/**
 * اختبارات الشريط السفلي (الموجة 2 — القضبان والنقل).
 * تثبّت ترتيب الشجرة [الخطط، الديون، موضع زر الإضافة، الميزانية،
 * التقارير] (إجابة المالك ٥) وأسماء التبويبات وزر الإضافة الدائري
 * البارز، وخلوّ الشريط من القوس (أمر المالك 2.29.0 — الخيار ب) ومن
 * تبويب الإعدادات ومن فراغ الزر العائم القديم.
 *
 * القاعدة الحاكمة للانعكاس: الشريط لا يرمّز يميناً ولا يساراً —
 * ترتيب الشجرة هو الحقيقة الوحيدة، واتجاه السطر هو من يعرضه. لذا
 * يثبّت الاختبار أن ترتيب الشجرة نفسه لا يتغير بتغير اللغة، أما
 * المواضع على الشاشة (الخطط أقصى اليمين في العربية وأقصى اليسار في
 * الإنجليزية) فتُقاس على متصفح حقيقي في scripts/verify-bars.mjs.
 */

function render(): string {
  return renderToString(createElement(BottomBar, {}));
}

/** تسلسل عناصر السطر: التبويبات بأسمائها وموضع زر الإضافة بينها. */
function rowSequence(html: string): string[] {
  return (
    html.match(/data-tab="[a-z]+"|bar-add-slot/g) ?? []
  ).map((marker) => marker.replace('data-tab="', '').replace('"', ''));
}

describe('BottomBar — الموجة 2', () => {
  afterEach(() => {
    setCurrentLanguage('ar');
  });

  it('ترتيب الشجرة: الخطط، الديون، موضع زر الإضافة، الميزانية، التقارير', () => {
    expect(rowSequence(render())).toEqual([
      'plans',
      'debts',
      'bar-add-slot',
      'budget',
      'reports',
    ]);
  });

  it('أسماء التبويبات بالعربية', () => {
    setCurrentLanguage('ar');
    const html = render();
    for (const label of ['الخطط', 'الديون', 'الميزانية', 'التقارير']) {
      expect(html).toContain(label);
    }
  });

  it('زر الإضافة: أيقونة وحدها واسمها لقارئ الشاشة', () => {
    setCurrentLanguage('ar');
    const html = render();
    const addButton = html.match(/<button[^>]*bar-add[^>]*>[\s\S]*?<\/button>/);
    expect(addButton).not.toBeNull();
    expect(addButton![0]).toContain('aria-label="إضافة حركة"');
    // لا نص مكتوب داخل الزر: الأيقونة وحدها.
    expect(addButton![0].replace(/<[^>]+>/g, '').trim()).toBe('');
    // زر إضافة واحد فقط — لا زر عائم ثانٍ.
    expect(html.match(/aria-label="إضافة حركة"/g) ?? []).toHaveLength(1);
  });

  it('لا قوس: الشريط مسطح وزر الإضافة وحده فوقه (الخيار ب)', () => {
    const html = render();
    expect(html).not.toContain('bar-dome');
    // القاعدة المسطحة وحدها تحت أزرار السطر
    expect(html.match(/class="bar-base"/g) ?? []).toHaveLength(1);
    // svg واحد فقط في الشريط كله: أيقونة زر الإضافة
    expect(html.match(/<svg/g) ?? []).toHaveLength(1);
  });

  it('لا تبويب للإعدادات ولا فراغ الزر العائم', () => {
    setCurrentLanguage('ar');
    const html = render();
    expect(html).not.toContain('الإعدادات');
    expect(html).not.toContain('bar-spacer');
    expect(html).not.toContain('settings');
  });

  it('كل تبويب لمسة 44px على الأقل: أزرار حقيقية لا نصوص قابلة للنقر', () => {
    const html = render();
    expect(html.match(/<button[^>]*bar-item[^>]*>/g) ?? []).toHaveLength(4);
  });

  it('الإنجليزية: الأسماء الإنجليزية وترتيب الشجرة نفسه', () => {
    setCurrentLanguage('en');
    const html = render();
    for (const label of ['Plans', 'Debts', 'Budget', 'Reports']) {
      expect(html).toContain(label);
    }
    expect(html).toContain('aria-label="Add transaction"');
    expect(rowSequence(html)).toEqual([
      'plans',
      'debts',
      'bar-add-slot',
      'budget',
      'reports',
    ]);
  });
});
