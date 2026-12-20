import type { Currency, Wallet } from '../../db/types';
import { pickMainWallets, walletCardLines } from '../utils/mainWalletCards';

interface Props {
  /** محافظ الرئيسية بأرصدتها، بترتيبها المعتمد كما يردها نظرة المحافظ. */
  rows: ReadonlyArray<{ wallet: Wallet; balance: number }>;
  currencyById: ReadonlyMap<number, Currency>;
}

/**
 * شبكة بطاقات المحافظ على الشاشة الرئيسية (الموجة 3 — 2.26.0): ثلاث
 * بطاقات في السطر، ثلاثة أسطر في كل بطاقة، وسقف ست محافظ — ما زاد يُترك
 * لنظرة المحافظ خلف «عرض الكل». مكوّن عرض خالص بلا استعلام ولا حالة،
 * فيُختبر رسمه الحقيقي في بيئة node.
 */
export function MainWalletGrid({ rows, currencyById }: Props) {
  return (
    <div className="main-wallet-grid">
      {pickMainWallets(rows).map(({ wallet, balance }) => {
        const lines = walletCardLines(
          wallet,
          balance,
          currencyById.get(wallet.currencyId),
        );
        return (
          <div
            key={wallet.id}
            className="main-wallet-card"
            title={lines.name}
          >
            <span className="main-wallet-line main-wallet-line-name">
              {lines.name}
            </span>
            <span className="main-wallet-line main-wallet-line-amount">
              {lines.amountGroups.map((group, i) => (
                <span key={i} className="main-wallet-amount-group">
                  {group}
                </span>
              ))}
            </span>
            <span className="main-wallet-line main-wallet-line-currency">
              {lines.currency}
            </span>
          </div>
        );
      })}
    </div>
  );
}
