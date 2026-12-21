import { t } from '../i18n';
import { ArchivedWalletsSection } from '../components/ArchivedWalletsSection';
import { ScreenHeader } from '../components/ScreenHeader';
import { WalletsEmptyHint } from '../components/WalletsEmptyHint';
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

  // الأقسام المعروضة: ما له محافظ ظاهرة أو محافظ مؤرشفة (الموجة 5 — د3:
  // قسم المؤرشفة يبقى مرئياً ولو لم يبقَ للعملة محفظة نشطة، كي يستطيع
  // المستخدم استرجاعها من النظرة نفسها).
  const visibleGroups = groups.filter(
    (group) => group.wallets.length > 0 || group.archived.length > 0,
  );

  return (
    <div className="main-screen">
      <ScreenHeader title={t('common.wallets')} onBack={onBack} />

      <div className="main-body">
        {!hasActiveCurrency ? (
          <div className="empty-state">
            <p>{t('currency.noneActiveHint')}</p>
          </div>
        ) : (
          <>
            {wallets.length === 0 && (
              <WalletsEmptyHint groups={groups} place="overview" />
            )}
            {visibleGroups.map((group) => (
              <div key={group.currency.id} className="wo-section">
                <div className="wo-head">
                  <span className="wo-head-name">{group.currency.name}</span>
                  <span className="wo-head-total">
                    {formatAmountWithSymbol(group.total, group.currency)}
                  </span>
                </div>

                {group.wallets.length > 0 && (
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
                )}

                <ArchivedWalletsSection
                  archived={group.archived}
                  id={`wo-archived-${group.currency.id}`}
                />
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}