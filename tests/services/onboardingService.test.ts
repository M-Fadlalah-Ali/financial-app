import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../src/db/database';
import { ValidationError } from '../../src/db/errors';
import {
  DEFAULT_CATEGORIES,
  ONBOARDED_KEY,
  completeOnboarding,
  isOnboardingDone,
} from '../../src/services/onboardingService';
import type { CatalogCurrency } from '../../src/domain/currencyCatalog';

async function baseInput(): Promise<{
  currency: CatalogCurrency;
  firstDayOfWeek: number;
  walletName: string;
}> {
  return {
    currency: {
      name: 'الدولار الأمريكي',
      code: 'USD',
      symbol: '$',
      decimalPlaces: 2,
      country: 'الولايات المتحدة',
      nameEn: 'United States dollar',
      countryEn: 'United States',
      group: 'pinned',
    },
    walletName: 'الصندوق',
    firstDayOfWeek: 0,
  };
}

describe('شاشة الدخول الأولى — ب5 (02 §4.0 / 01 §11.1)', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('يخلق العملة والمحفظة و18 تصنيفاً في معاملة واحدة وإعداداتها', async () => {
    const inp = await baseInput();
    await completeOnboarding({ ...inp, initialBalance: null });

    const currencies = await db.table('currencies').toArray();
    expect(currencies).toHaveLength(1);
    expect(currencies[0].code).toBe('USD');
    expect(currencies[0].decimalPlaces).toBe(2);

    const wallets = await db.table('wallets').toArray();
    expect(wallets).toHaveLength(1);
    expect(wallets[0].name).toBe('الصندوق');
    // رصيد صفري بلا حركة بدئية (02 §4.0: فارغ = صفر).
    const initialEvents = await db
      .table('financialEvents')
      .where('type')
      .equals('INITIAL_BALANCE')
      .toArray();
    expect(initialEvents).toHaveLength(0);

    const categories = await db.table('categories').toArray();
    expect(categories).toHaveLength(18);
    expect(
      categories.filter((c) => c.type === 'INCOME'),
    ).toHaveLength(5);
    expect(
      categories.filter((c) => c.type === 'EXPENSE'),
    ).toHaveLength(12);
    expect(
      categories.filter((c) => c.type === 'BOTH'),
    ).toHaveLength(1);
    // الرموز المثبتة من الوثائق (02 §4.6.4).
    const food = categories.find((c) => c.name === 'طعام');
    expect(food?.icon).toBe('restaurant');
    const fee = categories.find((c) => c.name === 'رسوم تحويل/عمولات');
    expect(fee?.icon).toBe('swap_horiz');

    // الإعدادات.
    const settings = await db.table('settings').toArray();
    const map = new Map(settings.map((s) => [s.key, s.value]));
    expect(map.get('first_day_of_week')).toBe('0');
    expect(map.get('primary_currency_id')).toBe(
      String(currencies[0].id),
    );
    expect(map.get('default_transfer_fee_category_id')).toBe(
      String(fee!.id),
    );
    expect(map.get(ONBOARDED_KEY)).toBe('true');
  });

  it('ينشئ حركة رصيد بدئي عند إدخال الرصيد الحالي', async () => {
    const inp = await baseInput();
    await completeOnboarding({ ...inp, initialBalance: 500_000 });

    const initialEvents = await db
      .table('financialEvents')
      .where('type')
      .equals('INITIAL_BALANCE')
      .toArray();
    expect(initialEvents).toHaveLength(1);
    // مقياس التخزين العام 4 منازل عشرية (mathService).
    expect(initialEvents[0].amount).toBe(500_000 * 10_000);
  });

  it('يحفظ وضع العرض عند اختياره', async () => {
    const inp = await baseInput();
    await completeOnboarding({ ...inp, themeMode: 'dark' });
    const row = await db.table('settings').get('theme_mode');
    expect(row?.value).toBe('dark');
  });

  it('يرفض الازدواج: الإعداد الأول مرة واحدة فقط', async () => {
    const inp = await baseInput();
    await completeOnboarding({ ...inp });
    await expect(completeOnboarding({ ...inp })).rejects.toThrow(
      ValidationError,
    );
  });

  it('التصنيفات الافتراضية 18 بالضبط وهي مشكلة من الوثائق', () => {
    expect(DEFAULT_CATEGORIES).toHaveLength(18);
    // البذر ثنائي اللغة (2.19.0): الاسم كائن {ar, en} — والافتراضي عربي.
    const names = new Set(DEFAULT_CATEGORIES.map((c) => c.name.ar));
    ['راتب', 'بيع', 'مكافأة', 'استثمار', 'إيرادات أخرى'].forEach((n) =>
      expect(names.has(n)).toBe(true),
    );
    ['طعام', 'مواصلات', 'فواتير', 'إيجار', 'صحة', 'تعليم', 'ترفيه',
     'ملابس', 'صيانة', 'تبرعات وصدقات', 'رسوم تحويل/عمولات',
     'مصاريف أخرى'].forEach((n) =>
      expect(names.has(n)).toBe(true),
    );
    expect(names.has('هدايا')).toBe(true);
    expect(DEFAULT_CATEGORIES.map((c) => c.name.en)).toContain('Food');
  });

  it('isOnboardingDone ينجز بالنظر إلى العملات عند غياب العلم', async () => {
    const inp = await baseInput();
    // قبل الإعداد.
    expect(await isOnboardingDone()).toBe(false);
    await completeOnboarding({ ...inp });
    // بعد الإعداد: مكتمل (بالعلم والعملات معاً).
    expect(await isOnboardingDone()).toBe(true);
  });
});

describe('isOnboardingDone — جهاز قديم بلا علم', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('يكتمل إن وُجدت عملات سابقة حتى بلا علم onboarded', async () => {
    // جهاز مستعمل: عملة موجودة دون وسم الإعداد.
    await db.table('currencies').add({
      name: 'USD',
      code: 'USD',
      decimalPlaces: 2,
      sortOrder: 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      isArchived: false,
    } as never);
    expect(await isOnboardingDone()).toBe(true);
  });
});
