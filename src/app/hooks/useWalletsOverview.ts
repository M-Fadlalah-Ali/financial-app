import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import type { Currency, Wallet } from '../../db/types';
import { getEventEffectOnWallet } from '../../domain/balanceService';

export interface WalletWithBalance {
  wallet: Wallet;
  balance: number;
}

export interface CurrencyTotal {
  currency: Currency;
  total: number;
}

/**
 * عملة واحدة ومحافظها المعروضة وإجماليها — بنية قسم واحد في
 * نظرة المحافظ (2.12.0 §2).
 */
export interface WalletsGroup {
  currency: Currency;
  wallets: WalletWithBalance[];
  /** مجموع أرصدة محافظ المجموعة (وحدات ×10^4). */
  total: number;
  /**
   * محافظ هذه العملة المؤرشفة (الموجة 5 — د3): أسماؤها لحساب العدد
   * وزر الاستعادة فقط — لا رصيد يُحسب لها ولا تدخل في total.
   */
  archived: Wallet[];
}

export interface WalletsOverview {
  wallets: WalletWithBalance[];
  totals: CurrencyTotal[];
  hasActiveCurrency: boolean;
  /** أقسام العملة بترتيب أول ظهور — عرض شاشة نظرة المحافظ. */
  groups: WalletsGroup[];
}

export function useWalletsOverview(): WalletsOverview | undefined {
  return useLiveQuery(() => computeWalletsOverview(), []);
}

/**
 * جسم استعلام نظرة المحافظ، مفصول عن useLiveQuery كي يُختبر
 * بالخدمات الحقيقية خارج React (2.12.0 §5).
 */
export async function computeWalletsOverview(): Promise<WalletsOverview> {
  const [wallets, currencies] = await Promise.all([
    db.table('wallets').toArray(),
    db.table('currencies').toArray(),
  ]);

  const activeCurrencies = currencies.filter((c) => !c.isArchived);
  const hasActiveCurrency = activeCurrencies.length > 0;

  const activeWallets = wallets
    .filter((w) => !w.isArchived)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const balanceById = new Map<number, number>();
  for (const w of activeWallets) balanceById.set(w.id, 0);

  // Load events per wallet using indexes.
  for (const w of activeWallets) {
    const [asSource, asDest] = await Promise.all([
      db
        .table('financialEvents')
        .where('sourceWalletId')
        .equals(w.id)
        .toArray(),
      db
        .table('financialEvents')
        .where('destinationWalletId')
        .equals(w.id)
        .toArray(),
    ]);

    // Avoid double-counting when source == destination (should not happen,
    // but be defensive).
    const events = [...asSource];
    for (const e of asDest) {
      if (e.sourceWalletId !== e.destinationWalletId) events.push(e);
    }

    let balance = 0;
    for (const event of events) {
      balance += getEventEffectOnWallet(event, w.id);
    }
    balanceById.set(w.id, balance);
  }

  const walletsWithBalance: WalletWithBalance[] = activeWallets.map((w) => ({
    wallet: w,
    balance: balanceById.get(w.id) ?? 0,
  }));

  const totalByCurrency = new Map<number, number>();
  for (const w of activeWallets) {
    const bal = balanceById.get(w.id) ?? 0;
    totalByCurrency.set(
      w.currencyId,
      (totalByCurrency.get(w.currencyId) ?? 0) + bal,
    );
  }

  const currencyById = new Map<number, Currency>();
  for (const c of currencies) currencyById.set(c.id, c);

  const totals: CurrencyTotal[] = [];
  for (const [curId, total] of totalByCurrency) {
    const currency = currencyById.get(curId);
    if (!currency) continue;
    if (currency.isArchived) continue;
    totals.push({ currency, total });
  }
  totals.sort((a, b) => a.currency.sortOrder - b.currency.sortOrder);

  // أقسام العملة (2.12.0 §2): تجميع بخريطة إدراج على المحافظ
  // بترتيبها المرتب — يضمن ترتيب الأقسام حسب أول ظهور للعملة
  // وترتيب المحافظ داخل القسم بترتيبها النسبي، بلا فرز إضافي.
  // العملة المؤرشفة/المفقودة تُستبعد كما تُستبعد من totals.
  const groups: WalletsGroup[] = [];
  const groupByCurrency = new Map<number, WalletsGroup>();
  const ensureGroup = (currency: Currency): WalletsGroup => {
    let group = groupByCurrency.get(currency.id);
    if (!group) {
      group = { currency, wallets: [], total: 0, archived: [] };
      groupByCurrency.set(currency.id, group);
      groups.push(group);
    }
    return group;
  };
  for (const wb of walletsWithBalance) {
    const currency = currencyById.get(wb.wallet.currencyId);
    if (!currency || currency.isArchived) continue;

    const group = ensureGroup(currency);
    group.wallets.push(wb);
    group.total += wb.balance;
  }

  // المحافظ المؤرشفة تلحق قسم عملتها إن كانت العملة نشطة (الموجة 5 —
  // د3): بترتيبها النسبي، بلا رصيد ولا حساب في total. العملة المؤرشفة
  // تُستبعد كما تُستبعد من totals فلا قسم لها ولا مؤرشفة فيه.
  const archivedWallets = wallets
    .filter((w) => w.isArchived)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  for (const w of archivedWallets) {
    const currency = currencyById.get(w.currencyId);
    if (!currency || currency.isArchived) continue;
    ensureGroup(currency).archived.push(w);
  }

  return {
    wallets: walletsWithBalance,
    totals,
    hasActiveCurrency,
    groups,
  };
}