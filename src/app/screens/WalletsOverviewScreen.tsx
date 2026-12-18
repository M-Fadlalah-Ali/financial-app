import { t } from '../i18n';
import { ScreenHeader } from '../components/ScreenHeader';
import { formatAmountWithSymbol } from '../utils/format';
import { useWalletsOverview } from '../hooks/useWalletsOverview';
import '../styles/main.css';

interface Props {
  onBack?: () => void;
}

export function WalletsOverviewScreen({ onBack }: Props) {
  const data = useWalletsOverview();

  if (data === undefined) {
    return (
      <div className="main-screen">
        <ScreenHeader title={t('common.wallets')} onBack={onBack} />
        <div className="main-body" />
      </div>
    );
  }

  const { groups, hasActiveCurrency, wallets } = data;

  return (
    <div className="main-screen">
      <ScreenHeader title={t('common.wallets')} onBack={onBack} />

      <div className="main-body">
        {!hasActiveCurrency ? (
          <div className="empty-state">
            <p>{t('currency.noneActiveHint')}</p>
          </div>
        ) : wallets.length === 0 ? (
          <div className="empty-state">
            <p>{t('wallet.noneHint')}</p>
          </div>
        ) : (
          <>
            {groups.map((group) => (
              <div key={group.currency.id} className="wo-section">
                <div className="wo-head">
                  <span className="wo-head-name">{group.currency.name}</span>
                  <span className="wo-head-total">
                    {formatAmountWithSymbol(group.total, group.currency)}
                  </span>
                </div>

                <div className="wo-wallets">
                  {group.wallets.map(({ wallet, balance }) => (
                    <div key={wallet.id} className="main-wallet-row">
                      <span className="main-wallet-name">{wallet.name}</span>
                      <span className="main-wallet-balance">
                        {formatAmountWithSymbol(balance, group.currency)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}