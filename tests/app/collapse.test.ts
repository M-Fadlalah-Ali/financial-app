import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

import { Collapse } from '../../src/app/components/Collapse';

/**
 * اختبارات مكوّن الطي (الموجة 1 — المكوّنات المشتركة).
 * بيئة node: نثبّت الرسم الأولي (renderToString) — الحقيقة البصرية
 * التي يراها المستخدم أول نظرة — ووصولية الزر والمحتوى المخفي.
 * التفاعل (الضغط) يُغطى بروافع الموجة 5 عند أول استعمال حقيقي.
 */

describe('Collapse — الموجة 1', () => {
  it('مطوي افتراضياً: الزر aria-expanded=false والمحتوى hidden', () => {
    const html = renderToString(
      createElement(
        Collapse,
        { title: 'المحافظ المؤرشفة', count: 3 },
        [createElement('p', { key: 'c' }, 'محتوى')],
      ),
    );
    expect(html).toContain('المحافظ المؤرشفة');
    expect(html).toContain('aria-expanded="false"');
    // المحتوى مخفي بسمة hidden الصريحة (لا نصاً عاماً — إذ السهم
    // يحمل aria-hidden في كل حالة). نستخرج وسم المحتوى نفسه.
    const contentDiv = html.match(/<div[^>]*collapse-content[^>]*>/)![0];
    expect(contentDiv).toMatch(/\shidden(?:="")?/);
    expect(html).toContain('محتوى');
    expect(html).toContain('aria-controls=');
  });

  it('defaultOpen يفتح المقطع: aria-expanded=true وبلا hidden على المحتوى', () => {
    const html = renderToString(
      createElement(
        Collapse,
        { title: 'قسم', defaultOpen: true },
        [createElement('p', { key: 'c' }, 'مرئي منذ البداية')],
      ),
    );
    expect(html).toContain('aria-expanded="true"');
    const contentDiv = html.match(/<div[^>]*collapse-content[^>]*>/)![0];
    expect(contentDiv).not.toMatch(/\shidden(?:="")?/);
    expect(html).toContain('مرئي منذ البداية');
  });

  it('الحالة المسيرة (open) تحكم حتى مع defaultOpen معاكس', () => {
    const html = renderToString(
      createElement(
        Collapse,
        { title: 'قسم', open: false, defaultOpen: true },
        [createElement('p', { key: 'c' }, 'محتوى')],
      ),
    );
    // القيمة الخارجية هي الحكم — مغلق رغم الابتدائية المفتوحة.
    expect(html).toContain('aria-expanded="false"');
    const contentDiv = html.match(/<div[^>]*collapse-content[^>]*>/)![0];
    expect(contentDiv).toMatch(/\shidden(?:="")?/);
  });

  it('العدد يُعرض بجانب العنوان في كلا الحالتين', () => {
    const html = renderToString(
      createElement(Collapse, { title: 'قسم', count: 7 }, ['x']),
    );
    expect(html).toContain('collapse-count');
    expect(html).toContain('7');
  });

  it('المعرّف الممرر يسري على المقطع والمحتوى (aria-controls متسق)', () => {
    const html = renderToString(
      createElement(Collapse, { title: 'قسم', id: 'archived-wallets' }, ['x']),
    );
    expect(html).toContain('id="archived-wallets"');
    expect(html).toContain('aria-controls="archived-wallets-content"');
    expect(html).toContain('id="archived-wallets-content"');
  });

  it('بلا عدد لا تُرسم شارة العدد أصلاً', () => {
    const html = renderToString(
      createElement(Collapse, { title: 'قسم' }, ['x']),
    );
    expect(html).not.toContain('collapse-count');
  });
});
