import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

import { WalletsEmptyHint } from '../../src/app/components/WalletsEmptyHint';
import { computeWalletsOverview, type WalletsGroup } from '../../src/app/hooks/useWalletsOverview';
import { setCurrentLanguage } from '../../src/app/i18n';
import { db } from '../../src/db/database';
import { archiveCurrency, createCurrency } from '../../src/services/currencyService';
import { archiveWallet, createWallet } from '../../src/services/walletService';

/**
 * رسالة «لا محافظ نشطة» حين تكون كل المحافظ مؤرشفة (2.30.0 — بأمر المالك:
 * «نعم»): كان التطبيق يقول «لا توجد محافظ، أنشئ واحدة» والمحافظ المؤرشفة
 * موجودة تحتها. بيئة node: رسم المكوّن بحالات أقسام العملة، ثم الحالة
 * نفسها من قاعدة البيانات الحقيقية (المؤرشفة تحت عملة نشطة تُحسب، وتحت
 * عملة مؤرشفة لا تُحسب لأنها لا تُعرض).
 */

const group = (archived: number, active = 0): WalletsGroup =>
  ({
    currency: { id: 1, name: 'ريال', code: 'SAR', symbol: 'ر.س', decimalPlaces: 2 },
    wallets: Array.from({ length: active }, () => ({ wallet: { id: 1, name: 'نقد' }, balance: 0 })),
    total: 0,
    archived: Array.from({ length: archived }, () => ({ id: 2, name: 'مدخرات' })),
  }) as unknown as WalletsGroup;

// renderToString يرمّز علامات التنصيص (&quot;) فتُفكّ قبل المقارنة
const hint = (groups: WalletsGroup[], place: 'overview' | 'home') =>
  renderToString(createElement(WalletsEmptyHint, { groups, place }))
    .match(/<p>([^<]*)<\/p>/)![1]
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

describe('WalletsEmptyHint — الرسم', () => {
  it('بلا محافظ أصلاً: الرسالة العامة في الموضعين', () => {
    setCurrentLanguage('ar');
    expect(hint([], 'overview')).toBe('لا توجد محافظ. يُرجى إنشاء محفظة أولاً.');
    expect(hint([], 'home')).toBe('لا توجد محافظ. يُرجى إنشاء محفظة أولاً.');
    setCurrentLanguage('ar');
  });

  it('كل المحافظ مؤرشفة: النظرة تذكر القسم وزر الاسترجاع', () => {
    setCurrentLanguage('ar');
    expect(hint([group(2)], 'overview')).toBe(
      'كل محافظك مؤرشفة. افتح «محافظ مؤرشفة» أسفل عملتها، واضغط «استرجاع» لمن تريد إعادته.',
    );
    setCurrentLanguage('ar');
  });

  it('كل المحافظ مؤرشفة: الرئيسية توجّه إلى النظرة و«محافظ مؤرشفة» (2.31.0)', () => {
    setCurrentLanguage('ar');
    expect(hint([group(1)], 'home')).toBe(
      'كل محافظك مؤرشفة. لتسترجيع واحدة: «عرض الكل» بجانب العنوان، ثم افتح «محافظ مؤرشفة» أسفل عملتها واضغط «استرجاع».',
    );
    setCurrentLanguage('ar');
  });

  it('قسم بلا مؤرشفة لا يغيّر الرسالة العامة', () => {
    setCurrentLanguage('ar');
    expect(hint([group(0, 3)], 'overview')).toBe('لا توجد محافظ. يُرجى إنشاء محفظة أولاً.');
    setCurrentLanguage('ar');
  });

  it('الإنجليزية: النصان', () => {
    setCurrentLanguage('en');
    expect(hint([group(1)], 'overview')).toBe(
      'All your wallets are archived. Open "Archived wallets" under a currency and tap "Restore" for the one you want back.',
    );
    expect(hint([group(1)], 'home')).toBe(
      'All your wallets are archived. To restore one: tap "View all" next to the title, open "Archived wallets" under its currency and tap "Restore".',
    );
    expect(hint([], 'home')).toBe('No wallets — please create one first.');
    setCurrentLanguage('ar');
  });
});

describe('من قاعدة البيانات — متى تُحسب المؤرشفة', () => {
  beforeEach(async () => {
    setCurrentLanguage('ar');
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('أُرشفت كل المحافظ: لا نشطة، وقسم عملته يحمل المؤرشفة فيُقال «كلها مؤرشفة»', async () => {
    const sarId = await createCurrency({ name: 'ريال', code: 'SAR', decimalPlaces: 2 });
    const w1 = await createWallet({ name: 'نقد', currencyId: sarId, initialBalance: 100_000 });
    const w2 = await createWallet({ name: 'بنك', currencyId: sarId, initialBalance: 200_000 });
    await archiveWallet(w1);
    await archiveWallet(w2);

    const data = await computeWalletsOverview();
    expect(data.wallets).toHaveLength(0);
    expect(data.groups).toHaveLength(1);
    expect(data.groups[0].archived.map((w) => w.name).sort()).toEqual(['بنك', 'نقد']);
    expect(hint(data.groups, 'overview')).toMatch(/^كل محافظك مؤرشفة/);
  });

  it('محفظة واحدة باقية نشطة: لا رسالة إطلاقاً (شرط الرسم لا يتحقق)', async () => {
    const sarId = await createCurrency({ name: 'ريال', code: 'SAR', decimalPlaces: 2 });
    const w1 = await createWallet({ name: 'نقد', currencyId: sarId, initialBalance: 100_000 });
    await createWallet({ name: 'بنك', currencyId: sarId, initialBalance: 200_000 });
    await archiveWallet(w1);

    const data = await computeWalletsOverview();
    expect(data.wallets).toHaveLength(1);
    expect(data.groups[0].archived).toHaveLength(1);
  });

  it('المؤرشفة تحت عملة مؤرشفة لا تُحسب (لا تُعرض بقرار المالك): الرسالة العامة', async () => {
    // عملة نشطة بلا محافظ كي يكون الشرط «لا توجد عملة نشطة» غير متحقق
    await createCurrency({ name: 'ريال', code: 'SAR', decimalPlaces: 2 });
    const usdId = await createCurrency({ name: 'دولار', code: 'USD', decimalPlaces: 2 });
    const w = await createWallet({ name: 'دولار نقد', currencyId: usdId, initialBalance: 100_000 });
    await archiveWallet(w);
    await archiveCurrency(usdId);

    const data = await computeWalletsOverview();
    expect(data.hasActiveCurrency).toBe(true);
    expect(data.wallets).toHaveLength(0);
    expect(data.groups).toHaveLength(0);
    expect(hint(data.groups, 'overview')).toBe('لا توجد محافظ. يُرجى إنشاء محفظة أولاً.');
  });
});
