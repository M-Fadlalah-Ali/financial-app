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

export interface WalletsOverview {
  wallets: WalletWithBalance[];
  totals: CurrencyTotal[];
  hasActiveCurrency: boolean;
}

export function useWalletsOverview(): WalletsOverview | undefined {
  return useLiveQuery(async () => {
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

    const walletsWithBalance: WalletWithBalance[] = activeWallets.map(
      (w) => ({ wallet: w, balance: balanceById.get(w.id) ?? 0 }),
    );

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

    return { wallets: walletsWithBalance, totals, hasActiveCurrency };
  }, []);
}