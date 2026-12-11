import { db } from '../db/database';
import type {
  Category,
  Currency,
  Debt,
  DebtPayment,
  FinancialEvent,
  FinancialPlan,
  Person,
  PlanPayment,
  Wallet,
} from '../db/types';

/*
 * خدمة البحث بالكلمة (ع4.1 — 2.11.0 §4).
 *
 * العقد المجمّد:
 * — نطاق البحث كل ما كتبه المستخدم بيده: الملاحظات (الحركات والخطط
 *   والديون ودفعاتها)، وأسماء المحافظ والأشخاص والتصنيفات والخطط.
 * — الأرقام مستبعدة صراحةً (المبالغ والتواريخ حقول عددية لا تدخل).
 * — التطبيع العربي على الجهتين (§4.1)، والاستعلام متعدد الكلمات = AND
 *   بين الكلمات وOR بين حقول الكيان الواحد.
 * — المؤرشف مشمول بعلامة، والترتيب الأحدث أولاً بعرف التقارير،
 *   والسقف 50 صفاً معروضاً لكل قسم مع بقاء العدد الكلي في totals.
 */

/** السقف المعروض لكل قسم — 2.11.0 §4.3. */
export const SEARCH_SECTION_LIMIT = 50;

const DIACRITICS_PATTERN = /[\u064B-\u065F\u0670]/g;
const TATWEEL_PATTERN = /\u0640/g;

/** خريطة توحيد الحروف العربية — 2.11.0 §4.1. */
const ARABIC_UNIFY: Record<string, string> = {
  'أ': 'ا',
  'إ': 'ا',
  'آ': 'ا',
  'ٱ': 'ا',
  'ة': 'ه',
  'ى': 'ي',
  'ؤ': 'و',
  'ئ': 'ي',
};

/**
 * تطبيع نص البحث والنصوص المبحوثة معاً: lower-case، إزالة التشكيل
 * والتطويل، توحيد الألف والتاء المربوطة والألف المقصورة والهمزات
 * المتوسطة، وطي المسافات وقص الطرفين.
 */
export function normalizeArabicText(text: string): string {
  let out = text.toLowerCase();
  out = out.replace(DIACRITICS_PATTERN, '');
  out = out.replace(TATWEEL_PATTERN, '');
  out = out.replace(/[\u0623\u0625\u0622\u0671]/g, (ch) => ARABIC_UNIFY[ch] ?? ch);
  out = out.replace(/[\u0629\u0649\u0624\u0626]/g, (ch) => ARABIC_UNIFY[ch] ?? ch);
  return out.replace(/\s+/g, ' ').trim();
}

/** يفصل الاستعلام إلى كلمات مطبَّعة — فارغ = لا بحث. */
export function tokenizeQuery(query: string): string[] {
  const normalized = normalizeArabicText(query);
  if (normalized === '') return [];
  return normalized.split(' ').filter((t) => t !== '');
}

/** كل كلمة تُطابق واحداً على الأقل من الحقول (AND بين الكلمات). */
function matchesAllTokens(tokens: string[], fields: string[]): boolean {
  return tokens.every((token) =>
    fields.some((field) => normalizeArabicText(field).includes(token)),
  );
}

/* ---------- أنواع النتائج المُثراة ---------- */

export interface EventHit {
  event: FinancialEvent;
  walletName: string;
  destinationWalletName?: string;
  categoryName?: string;
  currencyName: string;
  /** رمز العملة أو رمزها الأبجدي — للعرض بعرف سجل الحركات. */
  currencyLabel: string;
  decimalPlaces: number;
}

export interface WalletHit {
  wallet: Wallet;
  currencyName: string;
}

export interface PersonHit {
  person: Person;
}

export interface CategoryHit {
  category: Category;
}

export interface PlanHit {
  plan: FinancialPlan;
  currencyName: string;
  personName?: string;
}

export interface DebtHit {
  debt: Debt;
  personName: string;
  currencyName: string;
}

export interface SearchTotals {
  events: number;
  wallets: number;
  people: number;
  categories: number;
  plans: number;
  debts: number;
}

export interface SearchResults {
  events: EventHit[];
  wallets: WalletHit[];
  people: PersonHit[];
  categories: CategoryHit[];
  plans: PlanHit[];
  debts: DebtHit[];
  totals: SearchTotals;
}

const EMPTY_TOTALS: SearchTotals = {
  events: 0,
  wallets: 0,
  people: 0,
  categories: 0,
  plans: 0,
  debts: 0,
};

/** يقتطع السقف مع إبقاء الترتيب — يعيد [المعروض، العدد الكلي]. */
function capRows<T>(rows: T[]): [T[], number] {
  return [rows.slice(0, SEARCH_SECTION_LIMIT), rows.length];
}

/**
 * البحث الشامل في كل ما كتبه المستخدم بيده — 2.11.0 §4.
 * الاستعلام الفارغ أو الأبيض يعيد أقساماً فارغة بلا أي استعلام.
 */
export async function searchAll(query: string): Promise<SearchResults> {
  const tokens = tokenizeQuery(query);
  if (tokens.length === 0) {
    return {
      events: [],
      wallets: [],
      people: [],
      categories: [],
      plans: [],
      debts: [],
      totals: { ...EMPTY_TOTALS },
    };
  }

  const [
    events,
    wallets,
    currencies,
    categories,
    people,
    plans,
    debts,
    debtPayments,
    planPayments,
  ] = await Promise.all([
    db.table('financialEvents').toArray(),
    db.table('wallets').toArray(),
    db.table('currencies').toArray(),
    db.table('categories').toArray(),
    db.table('people').toArray(),
    db.table('financialPlans').toArray(),
    db.table('debts').toArray(),
    db.table('debtPayments').toArray(),
    db.table('planPayments').toArray(),
  ]);

  const walletById = new Map<number, Wallet>();
  for (const w of wallets as Wallet[]) walletById.set(w.id, w);
  const currencyById = new Map<number, Currency>();
  for (const c of currencies as Currency[]) currencyById.set(c.id, c);
  const categoryById = new Map<number, Category>();
  for (const c of categories as Category[]) categoryById.set(c.id, c);
  const personById = new Map<number, Person>();
  for (const p of people as Person[]) personById.set(p.id, p);

  const currencyNameOf = (currencyId: number): string =>
    currencyById.get(currencyId)?.name ?? '—';

  /* ---------- الحركات: الملاحظات فقط — الأرقام مستبعدة (§4.2) ---------- */

  const matchedEvents = (events as FinancialEvent[]).filter((e) =>
    e.notes !== undefined ? matchesAllTokens(tokens, [e.notes]) : false,
  );
  matchedEvents.sort((a, b) => {
    const da = a.date ?? '';
    const dbb = b.date ?? '';
    if (da !== dbb) return dbb.localeCompare(da);
    if (a.createdAt !== b.createdAt) return b.createdAt - a.createdAt;
    return b.id - a.id;
  });
  const [eventRows, eventsTotal] = capRows(
    matchedEvents.map((e) => {
      const source = walletById.get(e.sourceWalletId);
      const destination =
        e.destinationWalletId !== undefined
          ? walletById.get(e.destinationWalletId)
          : undefined;
      const currency = source
        ? currencyById.get(source.currencyId)
        : undefined;
      return {
        event: e,
        walletName: source?.name ?? '—',
        destinationWalletName: destination?.name,
        categoryName:
          e.categoryId !== undefined
            ? categoryById.get(e.categoryId)?.name
            : undefined,
        currencyName: source ? currencyNameOf(source.currencyId) : '—',
        currencyLabel: currency
          ? (currency.symbol ?? currency.code)
          : '—',
        decimalPlaces: currency?.decimalPlaces ?? 2,
      } satisfies EventHit;
    }),
  );

  /* ---------- المحافظ: الاسم والملاحظات ---------- */

  const matchedWallets = (wallets as Wallet[]).filter((w) =>
    matchesAllTokens(tokens, [w.name, w.notes ?? '']),
  );
  matchedWallets.sort((a, b) =>
    a.createdAt !== b.createdAt
      ? b.createdAt - a.createdAt
      : b.id - a.id,
  );
  const [walletRows, walletsTotal] = capRows(
    matchedWallets.map((w) => ({
      wallet: w,
      currencyName: currencyNameOf(w.currencyId),
    })),
  );

  /* ---------- الأشخاص: الاسم ---------- */

  const matchedPeople = (people as Person[]).filter((p) =>
    matchesAllTokens(tokens, [p.name]),
  );
  matchedPeople.sort((a, b) =>
    a.createdAt !== b.createdAt ? b.createdAt - a.createdAt : b.id - a.id,
  );
  const [personRows, peopleTotal] = capRows(
    matchedPeople.map((p) => ({ person: p })),
  );

  /* ---------- التصنيفات: الاسم ---------- */

  const matchedCategories = (categories as Category[]).filter((c) =>
    matchesAllTokens(tokens, [c.name]),
  );
  matchedCategories.sort((a, b) =>
    a.createdAt !== b.createdAt ? b.createdAt - a.createdAt : b.id - a.id,
  );
  const [categoryRows, categoriesTotal] = capRows(
    matchedCategories.map((c) => ({ category: c })),
  );

  /* ---------- الخطط: الاسم والملاحظات وملاحظات الدفعات (تُدمج تحت أبيها) ---------- */

  const notesByPlanId = new Map<number, string[]>();
  for (const pp of planPayments as PlanPayment[]) {
    if (pp.notes === undefined || pp.notes === '') continue;
    const list = notesByPlanId.get(pp.planId) ?? [];
    if (!list.includes(pp.notes)) list.push(pp.notes);
    notesByPlanId.set(pp.planId, list);
  }

  const matchedPlans = (plans as FinancialPlan[]).filter((plan) =>
    matchesAllTokens(tokens, [
      plan.name,
      plan.notes ?? '',
      ...(notesByPlanId.get(plan.id) ?? []),
    ]),
  );
  matchedPlans.sort((a, b) =>
    a.createdAt !== b.createdAt ? b.createdAt - a.createdAt : b.id - a.id,
  );
  const [planRows, plansTotal] = capRows(
    matchedPlans.map((plan) => ({
      plan,
      currencyName: currencyNameOf(plan.currencyId),
      personName:
        plan.personId !== undefined
          ? personById.get(plan.personId)?.name
          : undefined,
    })),
  );

  /* ---------- الديون: الملاحظات وملاحظات السدادات (تُدمج تحت أبيها) ---------- */

  const notesByDebtId = new Map<number, string[]>();
  for (const dp of debtPayments as DebtPayment[]) {
    if (dp.notes === undefined || dp.notes === '') continue;
    const list = notesByDebtId.get(dp.debtId) ?? [];
    if (!list.includes(dp.notes)) list.push(dp.notes);
    notesByDebtId.set(dp.debtId, list);
  }

  const matchedDebts = (debts as Debt[]).filter((debt) =>
    matchesAllTokens(tokens, [
      debt.notes ?? '',
      ...(notesByDebtId.get(debt.id) ?? []),
    ]),
  );
  matchedDebts.sort((a, b) =>
    a.createdAt !== b.createdAt ? b.createdAt - a.createdAt : b.id - a.id,
  );
  const [debtRows, debtsTotal] = capRows(
    matchedDebts.map((debt) => ({
      debt,
      personName: personById.get(debt.personId)?.name ?? '—',
      currencyName: currencyNameOf(debt.currencyId),
    })),
  );

  return {
    events: eventRows,
    wallets: walletRows,
    people: personRows,
    categories: categoryRows,
    plans: planRows,
    debts: debtRows,
    totals: {
      events: eventsTotal,
      wallets: walletsTotal,
      people: peopleTotal,
      categories: categoriesTotal,
      plans: plansTotal,
      debts: debtsTotal,
    },
  };
}
