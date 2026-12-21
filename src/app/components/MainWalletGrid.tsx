import { Fragment } from 'react';
import type { Currency, Wallet } from '../../db/types';
import { amountWrapPieces, pickMainWallets, walletCardLines } from '../utils/mainWalletCards';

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
 *
 * الرصيد نص واحد متصل كما في كل الشاشات؛ بعد كل فاصلة آلاف موضع التفاف
 * رخو (wbr) فقط، فيلتف الرصيد الطويل بين مجموعتيه عند ضيق البطاقة ولا
 * يُعكس ترتيب أرقامه (تصحيح 2.29.0 — انظر amountWrapPieces).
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
              {amountWrapPieces(lines.amount).map((piece, i, all) => (
                <Fragment key={i}>
                  {piece}
                  {i < all.length - 1 && <wbr />}
                </Fragment>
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
