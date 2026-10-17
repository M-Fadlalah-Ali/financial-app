import { ScreenHeader } from '../components/ScreenHeader';
import { formatAmountWithSymbol } from '../utils/format';
import { useWalletsOverview } from '../hooks/useWalletsOverview';
import type { Currency } from '../../db/types';
import '../styles/main.css';

interface Props {
  onBack?: () => void;
}

export function WalletsOverviewScreen({ onBack }: Props) {
  const data = useWalletsOverview();

  if (data === undefined) {
    return (
      <div className="main-screen">
        <ScreenHeader title="المحافظ" onBack={onBack} />
        <div className="main-body" />
      </div>
    );
  }

  const { wallets, totals, hasActiveCurrency } = data;

  const currencyById = new Map<number, Currency>();
  for (const t of totals) currencyById.set(t.currency.id, t.currency);

  return (
    <div className="main-screen">
      <ScreenHeader title="المحافظ" onBack={onBack} />

      <div className="main-body">
        {!hasActiveCurrency ? (
          <div className="empty-state">
            <p>لا توجد عملة نشطة. يُرجى تفعيل عملة واحدة على الأقل.</p>
          </div>
        ) : wallets.length === 0 ? (
          <div className="empty-state">
            <p>لا توجد محافظ. يُرجى إنشاء محفظة أولاً.</p>
          </div>
        ) : (
          <>
            {wallets.map(({ wallet, balance }) => {
              const currency = currencyById.get(wallet.currencyId);
              return (
                <div key={wallet.id} className="main-wallet-row">
                  <span className="main-wallet-name">{wallet.name}</span>
                  <span className="main-wallet-balance">
                    {currency
                      ? formatAmountWithSymbol(balance, currency)
                      : String(balance)}
                  </span>
                </div>
              );
            })}

            {totals.length > 0 && (
              <div className="main-totals">
                {totals.map(({ currency, total }) => (
                  <div key={currency.id} className="main-totals-row">
                    <span className="main-totals-label">
                      مجموع {currency.name}
                    </span>
                    <span>{formatAmountWithSymbol(total, currency)}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}