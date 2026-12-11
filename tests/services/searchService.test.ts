import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../src/db/database';
import { toStoredAmount } from '../../src/domain/mathService';
import {
  normalizeArabicText,
  SEARCH_SECTION_LIMIT,
  searchAll,
  tokenizeQuery,
} from '../../src/services/searchService';
import { createCategory } from '../../src/services/categoryService';
import { createCurrency } from '../../src/services/currencyService';
import { createPerson } from '../../src/services/personService';
import { createWallet } from '../../src/services/walletService';

/** يبذّر عالماً صغيراً ويعيد المعرفات — عرف الاختبارات الخدمية. */
async function seedBase() {
  const currencyId = await createCurrency({
    name: 'USD',
    code: 'USD',
    decimalPlaces: 2,
  });
  const walletId = await createWallet({ name: 'المحفظة الرئيسية', currencyId });
  const categoryId = await createCategory({ name: 'مؤسسة النقل', type: 'EXPENSE' });
  const personId = await createPerson({ name: 'أحمد السالم' });
  return { currencyId, walletId, categoryId, personId };
}

/** حركة مباشرة بعقد الحقول اللازمة. */
async function addEvent(input: {
  type: string;
  walletId: number;
  amount: number;
  date?: string;
  categoryId?: number;
  notes?: string;
  createdAt?: number;
}) {
  const now = input.createdAt ?? Date.now();
  return db.table('financialEvents').add({
    type: input.type,
    sourceWalletId: input.walletId,
    amount: toStoredAmount(String(input.amount)),
    date: input.date,
    categoryId: input.categoryId,
    notes: input.notes,
    createdAt: now,
    updatedAt: now,
  } as never) as Promise<number>;
}

describe('normalizeArabicText — 2.11.0 §4.1', () => {
  it('unifies alef forms', () => {
    expect(normalizeArabicText('أحمد إبراهيم')).toBe(
      normalizeArabicText('احمد ابراهيم'),
    );
    expect(normalizeArabicText('آبار')).toBe(normalizeArabicText('ابار'));
  });

  it('unifies taa marbuta, alef maqsura and middle hamzas', () => {
    expect(normalizeArabicText('مؤسسة')).toBe('موسسه');
    expect(normalizeArabicText('مستشفى')).toBe('مستشفي');
    expect(normalizeArabicText('سائل')).toBe('سايل');
  });

  it('strips diacritics and tatweel', () => {
    expect(normalizeArabicText('مُحَمَّد')).toBe(normalizeArabicText('محمد'));
    expect(normalizeArabicText('ســـوق')).toBe(normalizeArabicText('سوق'));
  });

  it('lower-cases latin and folds whitespace', () => {
    expect(normalizeArabicText('Grocery  Store')).toBe('grocery store');
    expect(normalizeArabicText('  خمس    كلمات ')).toBe('خمس كلمات');
  });

  it('tokenizes to empty for blank queries', () => {
    expect(tokenizeQuery('')).toEqual([]);
    expect(tokenizeQuery('   ')).toEqual([]);
  });
});

describe('searchAll — 2.11.0 §4', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('returns all sections empty for a blank query', async () => {
    const { walletId, categoryId } = await seedBase();
    await addEvent({
      type: 'EXPENSE',
      walletId,
      amount: 10,
      date: '2026-12-01',
      categoryId,
      notes: 'أجرة تاكسي',
    });

    const r = await searchAll('   ');
    expect(r.totals.events).toBe(0);
    expect(r.events).toHaveLength(0);
  });

  it('finds events by notes with arabic normalization (أحمد = احمد)', async () => {
    const { walletId, categoryId } = await seedBase();
    await addEvent({
      type: 'EXPENSE',
      walletId,
      amount: 25,
      date: '2026-12-02',
      categoryId,
      notes: 'دفعته لأحمد بالسوق',
    });

    const r = await searchAll('احمد');
    expect(r.totals.events).toBe(1);
    expect(r.events[0].event.notes).toBe('دفعته لأحمد بالسوق');
    expect(r.events[0].walletName).toBe('المحفظة الرئيسية');
    expect(r.events[0].categoryName).toBe('مؤسسة النقل');
  });

  it('matches multi-word queries with AND across fields', async () => {
    const { walletId, categoryId } = await seedBase();
    await addEvent({
      type: 'EXPENSE',
      walletId,
      amount: 25,
      date: '2026-12-02',
      categoryId,
      notes: 'دفعته لأحمد بالسوق',
    });
    await addEvent({
      type: 'EXPENSE',
      walletId,
      amount: 30,
      date: '2026-12-03',
      categoryId,
      notes: 'أجرة تاكسي',
    });

    const both = await searchAll('احمد سوق');
    expect(both.totals.events).toBe(1);

    const one = await searchAll('سوق');
    expect(one.totals.events).toBe(1);
  });

  it('does not match amounts or dates — numbers excluded (§4.2)', async () => {
    const { walletId, categoryId } = await seedBase();
    await addEvent({
      type: 'EXPENSE',
      walletId,
      amount: 250,
      date: '2026-12-02',
      categoryId,
      notes: 'فاتورة الشهر',
    });

    const r = await searchAll('250');
    expect(r.totals.events).toBe(0);
    const d = await searchAll('2026');
    expect(d.totals.events).toBe(0);
  });

  it('finds wallets, people and categories by name — archived included', async () => {
    const { currencyId, categoryId } = await seedBase();
    const archWallet = await createWallet({
      name: 'محفظة السفر',
      currencyId,
    });
    await db.table('wallets').update(archWallet, { isArchived: true });
    await createPerson({ name: 'سالم المؤرشف' });

    const w = await searchAll('سفر');
    expect(w.totals.wallets).toBe(1);
    expect(w.wallets[0].wallet.isArchived).toBe(true);
    expect(w.wallets[0].currencyName).toBe('USD');

    const p = await searchAll('المؤرشف');
    expect(p.totals.people).toBe(1);

    const c = await searchAll('النقل');
    expect(c.totals.categories).toBe(1);
    expect(c.categories[0].category.id).toBe(categoryId);
  });

  it('merges plan payment notes under the parent plan without duplication', async () => {
    const { currencyId } = await seedBase();
    const now = Date.now();
    const planId = (await db.table('financialPlans').add({
      name: 'خطة الجامعة',
      type: 'SAVING',
      totalAmount: toStoredAmount('1200'),
      currencyId,
      status: 'active',
      isArchived: false,
      scheduleMethod: 'auto',
      createdAt: now,
      updatedAt: now,
    })) as number;
    // دفعتان بملاحظتين متطابقتين تحت الخطة نفسها — تُدمجان بلا تكرار.
    await db.table('planPayments').add({
      planId,
      expectedDate: '2027-01-01',
      expectedAmount: toStoredAmount('100'),
      isDeferred: false,
      notes: 'قسط الاحمد',
      createdAt: now,
      updatedAt: now,
    });
    await db.table('planPayments').add({
      planId,
      expectedDate: '2027-02-01',
      expectedAmount: toStoredAmount('100'),
      isDeferred: false,
      notes: 'قسط الاحمد الثاني',
      createdAt: now,
      updatedAt: now,
    });

    const r = await searchAll('احمد');
    expect(r.totals.plans).toBe(1);
    expect(r.plans).toHaveLength(1);
    expect(r.plans[0].plan.name).toBe('خطة الجامعة');
    expect(r.plans[0].currencyName).toBe('USD');
  });

  it('finds plans by name and debts by notes with person enrichment', async () => {
    const { currencyId, personId } = await seedBase();
    const now = Date.now();
    await db.table('financialPlans').add({
      name: 'خطة الإيجار',
      type: 'RENT',
      totalAmount: toStoredAmount('500'),
      currencyId,
      status: 'active',
      isArchived: false,
      scheduleMethod: 'auto',
      createdAt: now,
      updatedAt: now,
    });
    const debtId = (await db.table('debts').add({
      personId,
      type: 'RECEIVABLE',
      originalAmount: toStoredAmount('300'),
      remainingAmount: toStoredAmount('300'),
      status: 'active',
      isArchived: false,
      currencyId,
      notes: 'قرض الاحمد القديم',
      createdAt: now,
      updatedAt: now,
    })) as number;

    const p = await searchAll('الايجار');
    expect(p.totals.plans).toBe(1);

    const d = await searchAll('احمد');
    expect(d.totals.debts).toBe(1);
    expect(d.debts[0].debt.id).toBe(debtId);
    expect(d.debts[0].personName).toBe('أحمد السالم');
  });

  it('orders events newest first by date then creation', async () => {
    const { walletId, categoryId } = await seedBase();
    const t0 = 1000;
    const t1 = 2000;
    await addEvent({
      type: 'EXPENSE',
      walletId,
      amount: 10,
      date: '2026-12-01',
      categoryId,
      notes: 'كلمة مشتركة',
      createdAt: t0,
    });
    await addEvent({
      type: 'EXPENSE',
      walletId,
      amount: 10,
      date: '2026-12-05',
      categoryId,
      notes: 'كلمة مشتركة',
      createdAt: t1,
    });

    const r = await searchAll('كلمة');
    expect(r.totals.events).toBe(2);
    expect(r.events[0].event.date).toBe('2026-12-05');
  });

  it('caps displayed rows at 50 while totals keep the full count', async () => {
    const { walletId, categoryId } = await seedBase();
    for (let i = 0; i < SEARCH_SECTION_LIMIT + 7; i++) {
      await addEvent({
        type: 'EXPENSE',
        walletId,
        amount: 1,
        date: `2026-12-${String((i % 28) + 1).padStart(2, '0')}`,
        categoryId,
        notes: `تكرار رقم ${i}`,
        createdAt: 1000 + i,
      });
    }

    const r = await searchAll('تكرار');
    expect(r.totals.events).toBe(SEARCH_SECTION_LIMIT + 7);
    expect(r.events).toHaveLength(SEARCH_SECTION_LIMIT);
  });

  it('keeps sections exclusive — a note word does not surface names', async () => {
    const { walletId } = await seedBase();
    await addEvent({
      type: 'EXPENSE',
      walletId,
      amount: 5,
      date: '2026-12-01',
      notes: 'قيد وصف خاص لا يشبه أسماء الكيانات',
    });

    const r = await searchAll('وصف');
    expect(r.totals.events).toBe(1);
    expect(r.totals.wallets).toBe(0);
    expect(r.totals.categories).toBe(0);
    expect(r.totals.people).toBe(0);
  });
});
