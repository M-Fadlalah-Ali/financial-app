import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

import { ArchivedWalletsSection } from '../../src/app/components/ArchivedWalletsSection';
import { setCurrentLanguage } from '../../src/app/i18n';
import type { Wallet } from '../../src/db/types';

/**
 * قسم «محافظ مؤرشفة» المطوي (الموجة 5 — د3): بيئة node تثبّت الرسم
 * الأولي — مطوٍ افتراضياً بعددٍ في العنوان، وصفوفه بلا أرصدة، وزر
 * الاسترجاع باسم المحفظة للقارئ الشاشة. الاسترجاع الحقيقي (الفعل في
 * قاعدة البيانات وعودة المحفظة إلى قائمة عملتها) في فحص المتصفح.
 */

const wallet = (id: number, name: string): Wallet => ({
  id,
  name,
  currencyId: 1,
  sortOrder: id,
  isArchived: true,
  createdAt: 1,
  updatedAt: 1,
} as unknown as Wallet);

describe('ArchivedWalletsSection — الموجة 5', () => {
  it('بلا محافظ مؤرشفة لا يرسم شيئاً', () => {
    const html = renderToString(createElement(ArchivedWalletsSection, { archived: [], id: 's' }));
    expect(html).toBe('');
  });

  it('مطوٍ افتراضياً: العنوان والعدد، والمحتوى مخفي', () => {
    setCurrentLanguage('ar');
    const html = renderToString(
      createElement(ArchivedWalletsSection, {
        archived: [wallet(2, 'مؤرشفة أولى'), wallet(3, 'مؤرشفة ثانية')],
        id: 'wo-archived-1',
      }),
    );
    expect(html).toContain('محافظ مؤرشفة');
    expect(html).toMatch(/collapse-count[^>]*>2</);
    expect(html).toContain('aria-expanded="false"');
    expect(html).toMatch(/id="wo-archived-1"/);
    expect(html).toContain('aria-controls="wo-archived-1-content"');
    const content = html.match(/<div[^>]*collapse-content[^>]*>/)![0];
    expect(content).toMatch(/\shidden(?:="")?/);
    setCurrentLanguage('ar');
  });

  it('كل صف: الاسم وحالة الأرشفة وزر استرجاع باسمه — ولا رصيد', () => {
    setCurrentLanguage('ar');
    const html = renderToString(
      createElement(ArchivedWalletsSection, { archived: [wallet(2, 'مدخرات')], id: 's' }),
    );
    expect(html).toContain('مدخرات');
    expect(html).toMatch(/wo-archived-badge[^>]*>مؤرشفة</);
    expect(html).toMatch(/class="wo-restore"[^>]*aria-label="استرجاع مدخرات"/);
    expect(html).not.toMatch(/main-wallet-balance/);
    expect(html).not.toMatch(/ر\.س/);
    setCurrentLanguage('ar');
  });

  it('الإنجليزية: العنوان والحالة واسم الزر', () => {
    setCurrentLanguage('en');
    const html = renderToString(
      createElement(ArchivedWalletsSection, { archived: [wallet(2, 'Savings')], id: 's' }),
    );
    expect(html).toContain('Archived wallets');
    expect(html).toMatch(/wo-archived-badge[^>]*>Archived</);
    expect(html).toMatch(/class="wo-restore"[^>]*aria-label="Restore Savings"[^>]*>Restore</);
    setCurrentLanguage('ar');
  });
});
