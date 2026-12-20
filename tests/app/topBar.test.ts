import { afterEach, describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

import { TopBar } from '../../src/app/components/TopBar';
import { setCurrentLanguage } from '../../src/app/i18n';

/**
 * اختبارات الشريط العلوي (الموجة 2 — القضبان والنقل).
 * بيئة node: نثبّت الرسم الأولي (renderToString) — اسم التطبيق،
 * والمداخل الثلاثة بأيقوناتها وحدها (ملاحظة المالك ١: لا اسم مكتوب
 * قبلها ولا بعدها)، وترتيبها في الشجرة، وشارة عدد التنبيهات.
 * المواضع البصرية (يمين/يسار وانعكاسها) تُفحص على متصفح حقيقي في
 * scripts/verify-bars.mjs لأن بيئة node لا تحسب تصميماً.
 */

/** النص المرئي داخل قطعة HTML: يحذف كل الوسوم ويبقي ما بقى من حروف. */
function visibleText(html: string): string {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** أزرار المداخل الثلاثة بترتيبها في الشجرة (كل وسم حتى إغلاقه). */
function actionButtons(html: string): string[] {
  return (
    html.match(/<button[^>]*top-bar-action[^>]*>[\s\S]*?<\/button>/g) ?? []
  );
}

function ariaLabel(buttonHtml: string): string {
  return buttonHtml.match(/aria-label="([^"]*)"/)![1];
}

function render(notifCount = 0): string {
  return renderToString(createElement(TopBar, { notifCount }));
}

describe('TopBar — الموجة 2', () => {
  afterEach(() => {
    setCurrentLanguage('ar');
  });

  it('اسم التطبيق عنوان للشريط', () => {
    setCurrentLanguage('ar');
    const html = render();
    expect(html).toContain('top-bar-title');
    expect(html).toContain('التطبيق المالي');
  });

  it('ثلاثة مداخل بترتيب [الإعدادات، التنبيهات، البحث]', () => {
    setCurrentLanguage('ar');
    const labels = actionButtons(render()).map(ariaLabel);
    expect(labels).toEqual(['الإعدادات', 'التنبيهات', 'البحث']);
  });

  it('الأيقونات وحدها: لا اسم مكتوب داخل أي زر من الثلاثة', () => {
    setCurrentLanguage('ar');
    const buttons = actionButtons(render());
    expect(buttons).toHaveLength(3);
    for (const button of buttons) {
      expect(visibleText(button)).toBe('');
    }
  });

  it('كل زر يحمل أيقونة واحدة مخفية من قارئ الشاشة', () => {
    const buttons = actionButtons(render());
    for (const button of buttons) {
      const svgs = button.match(/<svg[^>]*>/g) ?? [];
      expect(svgs).toHaveLength(1);
      expect(svgs[0]).toContain('aria-hidden="true"');
    }
  });

  it('بلا تنبيهات مستحقة لا تُرسم الشارة', () => {
    const html = render(0);
    expect(html).not.toContain('top-bar-badge');
    expect(ariaLabel(actionButtons(html)[1])).toBe('التنبيهات');
  });

  it('الشارة على الجرس وحده وتحمل العدد بأرقام العرض العربية', () => {
    setCurrentLanguage('ar');
    const html = render(3);
    expect(html.match(/top-bar-badge/g) ?? []).toHaveLength(1);
    const [settings, bell, search] = actionButtons(html);
    expect(settings).not.toContain('top-bar-badge');
    expect(search).not.toContain('top-bar-badge');
    expect(bell).toContain('top-bar-badge');
    expect(visibleText(bell)).toBe('٣');
  });

  it('اسم الجرس يعلن العدد لقارئ الشاشة، والشارة نفسها صامتة', () => {
    setCurrentLanguage('ar');
    const html = render(3);
    expect(ariaLabel(actionButtons(html)[1])).toBe('التنبيهات: ٣');
    const badge = html.match(/<span[^>]*top-bar-badge[^>]*>/)![0];
    expect(badge).toContain('aria-hidden="true"');
  });

  it('الموجة 4 (د1): الشارة بسقف 99+ — 99 كما هو و100 فأكثر «٩٩+»، والاسم الحقيقي كامل', () => {
    setCurrentLanguage('ar');
    expect(visibleText(actionButtons(render(99))[1])).toBe('٩٩');
    expect(visibleText(actionButtons(render(100))[1])).toBe('٩٩+');
    expect(visibleText(actionButtons(render(250))[1])).toBe('٩٩+');
    // الاسم لقارئ الشاشة يبقى على العدد الحقيقي لا المقيَّد.
    expect(ariaLabel(actionButtons(render(250))[1])).toBe('التنبيهات: ٢٥٠');
  });

  it('الموجة 4 (د1): السقف بالإنجليزية «99+» بأرقام لاتينية', () => {
    setCurrentLanguage('en');
    expect(visibleText(actionButtons(render(140))[1])).toBe('99+');
    expect(ariaLabel(actionButtons(render(140))[1])).toBe('Alerts: 140');
  });

  it('الإنجليزية: العنوان والمداخل بأسمائها الإنجليزية ورقم لاتيني', () => {
    setCurrentLanguage('en');
    const html = render(3);
    expect(html).toContain('Financial App');
    const buttons = actionButtons(html);
    expect(buttons.map(ariaLabel)).toEqual(['Settings', 'Alerts: 3', 'Search']);
    expect(visibleText(buttons[1])).toBe('3');
    for (const [index, button] of buttons.entries()) {
      if (index !== 1) expect(visibleText(button)).toBe('');
    }
  });
});
