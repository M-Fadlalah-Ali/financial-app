import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../src/db/database';
import { createCurrency } from '../../src/services/currencyService';
import { createStandardEvent } from '../../src/services/eventService';
import { createWallet } from '../../src/services/walletService';
import { computeWalletsOverview } from '../../src/app/hooks/useWalletsOverview';

/* ---------- الاختبارات (2.12.0 §5) ---------- */

describe('computeWalletsOverview — أقسام العملة (groups)', () => {
  beforeEach(async () => {
    await db.table('financialEvents').clear();
    await db.table('wallets').clear();
    await db.table('currencies').clear();
  });

  afterEach(async () => {
    await db.table('financialEvents').clear();
    await db.table('wallets').clear();
    await db.table('currencies').clear();
  });

  it('1. تجميع أساسي: عملتان، مجموعتان، الإجمالي مجموع محافظ كل قسم', async () => {
    const sarId = await createCurrency({
      name: 'ريال سعودي',
      code: 'SAR',
      decimalPlaces: 2,
    });
    const usdId = await createCurrency({
      name: 'دولار أمريكي',
      code: 'USD',
      decimalPlaces: 2,
    });

    await createWallet({ name: 'نقد', currencyId: sarId, initialBalance: 800_000 });
    await createWallet({ name: 'بنك', currencyId: sarId, initialBalance: 1_200_000 });
    await createWallet({ name: 'دولار نقد', currencyId: usdId, initialBalance: 130_000 });

    const data = await computeWalletsOverview();
    expect(data.groups.length).toBe(2);

    const [g1, g2] = data.groups;
    expect(g1.currency.id).toBe(sarId);
    expect(g1.wallets.map((w) => w.wallet.name)).toEqual(['نقد', 'بنك']);
    expect(g1.total).toBe(20_000_000_000); // 2,000.00 ر.س بوحدات المخزن ×10^4

    expect(g2.currency.id).toBe(usdId);
    expect(g2.wallets.length).toBe(1);
    expect(g2.total).toBe(1_300_000_000); // 130.00 $ بوحدات المخزن
  });

  it('2. العرض الموحد: عملة بمحفظة واحدة لها مجموعة كاملة', async () => {
    const eurId = await createCurrency({
      name: 'يورو',
      code: 'EUR',
      decimalPlaces: 2,
    });
    await createWallet({ name: 'وحيدة', currencyId: eurId, initialBalance: 500_000 });

    const data = await computeWalletsOverview();
    expect(data.groups.length).toBe(1);
    expect(data.groups[0].total).toBe(5_000_000_000); // 500.00 بوحدات المخزن
    expect(data.groups[0].wallets.length).toBe(1);
  });

  it('3. ترتيب الأقسام بترتيب أول ظهور، والمحافظ داخلية بترتيبها النسبي', async () => {
    const cur1Id = await createCurrency({ name: 'ليرة', code: 'LBP', decimalPlaces: 2 });
    const cur2Id = await createCurrency({ name: 'دينار', code: 'KWD', decimalPlaces: 2 });

    // ترتيب الإنشاء يحدد sortOrder: أ(ليرة)، ب(دينار)، ج(ليرة)
    await createWallet({ name: 'أ', currencyId: cur1Id, initialBalance: 100 });
    await createWallet({ name: 'ب', currencyId: cur2Id, initialBalance: 200 });
    await createWallet({ name: 'ج', currencyId: cur1Id, initialBalance: 300 });

    const data = await computeWalletsOverview();
    expect(data.groups.map((g) => g.currency.code)).toEqual(['LBP', 'KWD']);
    expect(data.groups[0].wallets.map((w) => w.wallet.name)).toEqual(['أ', 'ج']);
    expect(data.groups[0].total).toBe(4_000_000); // (100+300) رصيدا عرض ×10^4
  });

  it('4. المحفظة المؤرشفة خارج المجموعات، والعملة المؤرشفة بالكامل بلا قسم', async () => {
    const sarId = await createCurrency({ name: 'ريال', code: 'SAR', decimalPlaces: 2 });
    const usdId = await createCurrency({ name: 'دولار', code: 'USD', decimalPlaces: 2 });

    const keptId = await createWallet({ name: 'باقية', currencyId: sarId, initialBalance: 700_000 });
    const archivedId = await createWallet({ name: 'مؤرشفة', currencyId: sarId, initialBalance: 999_999 });
    await createWallet({ name: 'دولار وحيدة', currencyId: usdId, initialBalance: 50_000 });

    await db.table('wallets').update(archivedId, { isArchived: true });
    await db.table('currencies').update(usdId, { isArchived: true });

    const data = await computeWalletsOverview();
    expect(data.groups.length).toBe(1);
    expect(data.groups[0].currency.id).toBe(sarId);
    expect(data.groups[0].wallets.map((w) => w.wallet.id)).toEqual([keptId]);
    expect(data.groups[0].total).toBe(7_000_000_000); // 700.00 بوحدات المخزن
    // التوازي القائم: totals تتخطى العملة المؤرشفة كذلك.
    expect(data.totals.map((t) => t.currency.id)).toEqual([sarId]);
    // الموجة 5 — د3: المؤرشفة تُعرض للاسترجاع في قسم عملتها، بلا رصيد
    // ولا حساب في total؛ والعملة المؤرشفة كلها (ومحفظتها) بلا قسم.
    expect(data.groups[0].archived.map((w) => w.id)).toEqual([archivedId]);
    expect(data.wallets.some((w) => w.wallet.id === archivedId)).toBe(false);
  });

  it('8. الموجة 5 — د3: قسم العملة يحمل مؤرشفته بترتيبها النسبي، وتبقى وحده بلا محافظ نشطة', async () => {
    const sarId = await createCurrency({ name: 'ريال', code: 'SAR', decimalPlaces: 2 });
    await createWallet({ name: 'نشطة', currencyId: sarId, initialBalance: 100_000 });
    const a1 = await createWallet({ name: 'أولى مؤرشفة', currencyId: sarId });
    const a2 = await createWallet({ name: 'ثانية مؤرشفة', currencyId: sarId });
    const a3 = await createWallet({ name: 'ثالثة مؤرشفة', currencyId: sarId });
    await db.table('wallets').update(a1, { isArchived: true });
    await db.table('wallets').update(a2, { isArchived: true });
    await db.table('wallets').update(a3, { isArchived: true });

    const data = await computeWalletsOverview();
    expect(data.groups.length).toBe(1);
    expect(data.groups[0].archived.map((w) => w.id)).toEqual([a1, a2, a3]);
    expect(data.groups[0].wallets.map((w) => w.wallet.name)).toEqual(['نشطة']);
    // مجموع القسم من النشطة فقط
    expect(data.groups[0].total).toBe(1_000_000_000);
  });

  it('9. الموجة 5 — د3: كل محافظ العملة مؤرشفة: القسم قائم بمؤرشفته وخانتا wallets وtotal فارغتان', async () => {
    const sarId = await createCurrency({ name: 'ريال', code: 'SAR', decimalPlaces: 2 });
    const only = await createWallet({ name: 'الوحيدة', currencyId: sarId, initialBalance: 50_000 });
    await db.table('wallets').update(only, { isArchived: true });

    const data = await computeWalletsOverview();
    expect(data.wallets).toEqual([]);
    expect(data.totals).toEqual([]);
    expect(data.hasActiveCurrency).toBe(true);
    expect(data.groups.length).toBe(1);
    expect(data.groups[0].wallets).toEqual([]);
    expect(data.groups[0].total).toBe(0);
    expect(data.groups[0].archived.map((w) => w.id)).toEqual([only]);
  });

  it('5. رصيد صفري يعرض ويجمع', async () => {
    const sarId = await createCurrency({ name: 'ريال', code: 'SAR', decimalPlaces: 2 });
    const wId = await createWallet({ name: 'صفرية', currencyId: sarId, initialBalance: 0 });
    await createStandardEvent({
      type: 'INCOME',
      walletId: wId,
      amountStored: 250_000,
      date: '2026-12-01',
    });
    // مصروف يعيد الرصيد إلى الصفر بعد الإيراد.
    await createStandardEvent({
      type: 'EXPENSE',
      walletId: wId,
      amountStored: 250_000,
      date: '2026-12-02',
    });

    const data = await computeWalletsOverview();
    expect(data.groups.length).toBe(1);
    expect(data.groups[0].wallets[0].balance).toBe(0);
    expect(data.groups[0].total).toBe(0);
  });

  it('6. لا انكسار: الحقول القائمة (wallets/totals/hasActiveCurrency) بقيمها السابقة', async () => {
    const sarId = await createCurrency({ name: 'ريال', code: 'SAR', decimalPlaces: 2 });
    await createWallet({ name: 'نقد', currencyId: sarId, initialBalance: 300_000 });

    const data = await computeWalletsOverview();
    expect(data.hasActiveCurrency).toBe(true);
    expect(data.wallets.length).toBe(1);
    expect(data.wallets[0].balance).toBe(3_000_000_000);
    expect(data.totals.length).toBe(1);
    expect(data.totals[0].total).toBe(3_000_000_000);
  });

  it('7. total المجموعة يساوي totals القائمة للعملة نفسها (مصدر رقم واحد)', async () => {
    const sarId = await createCurrency({ name: 'ريال', code: 'SAR', decimalPlaces: 2 });
    const usdId = await createCurrency({ name: 'دولار', code: 'USD', decimalPlaces: 2 });
    await createWallet({ name: 'نقد', currencyId: sarId, initialBalance: 450_000 });
    await createWallet({ name: 'بنك', currencyId: sarId, initialBalance: 550_000 });
    await createWallet({ name: 'دولار', currencyId: usdId, initialBalance: 130_000 });

    const data = await computeWalletsOverview();
    expect(data.groups.length).toBe(data.totals.length);
    for (const g of data.groups) {
      const t = data.totals.find((x) => x.currency.id === g.currency.id);
      expect(t).toBeDefined();
      expect(g.total).toBe(t!.total);
    }
  });
});
