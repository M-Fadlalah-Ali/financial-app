import { afterEach, describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

import { SourceBadge } from '../../src/app/components/SourceBadge';
import { setCurrentLanguage, t } from '../../src/app/i18n';

/**
 * اختبارات شارة مصدر الحركة (الموجة 1 — المكوّنات المشتركة).
 * تثبّت الرسم بالكلاسين المميزين ونص القاموس بالغتين — الشارة
 * أول مكوّنات الموجة التي تحمل نصاً داخلياً، فالماسح الحاكم
 * (uiStringsI18n) يمسك مفاتيحها إلزامياً.
 */

describe('SourceBadge — الموجة 1', () => {
  afterEach(() => {
    setCurrentLanguage('ar');
  });

  it('اليدوي: كلاس التمييز ونص القاموس العربي', () => {
    setCurrentLanguage('ar');
    const html = renderToString(createElement(SourceBadge, { source: 'manual' }));
    expect(html).toContain('source-badge-manual');
    expect(html).toContain(t('sourceBadge.manual'));
    expect(html).toContain('يدوي');
  });

  it('المولّد: كلاس التمييز ونص القاموس العربي', () => {
    setCurrentLanguage('ar');
    const html = renderToString(createElement(SourceBadge, { source: 'generated' }));
    expect(html).toContain('source-badge-generated');
    expect(html).toContain('مولّد');
  });

  it('الإنجليزية: نصا القاموس بنصهما الإنجليزي', () => {
    setCurrentLanguage('en');
    const manual = renderToString(createElement(SourceBadge, { source: 'manual' }));
    expect(manual).toContain('Manual');
    const generated = renderToString(createElement(SourceBadge, { source: 'generated' }));
    expect(generated).toContain('Auto');
  });

  it('النقطة الزخرفية مخفية من قارئ الشاشة (aria-hidden)', () => {
    const html = renderToString(createElement(SourceBadge, { source: 'manual' }));
    expect(html).toContain('aria-hidden="true"');
  });

  it('title يطابق النص المعروض — تلميح لا معلومة جديدة', () => {
    setCurrentLanguage('ar');
    const html = renderToString(createElement(SourceBadge, { source: 'generated' }));
    expect(html).toContain('title="مولّد آلياً"');
  });
});
