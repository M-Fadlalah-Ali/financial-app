import { useState } from 'react';
import type { Wallet } from '../../db/types';
import { unarchiveWallet } from '../../services/walletService';
import { Collapse } from './Collapse';
import { t, tParams } from '../i18n';

interface Props {
  /** محافظ العملة المؤرشفة بترتيبها النسبي. */
  archived: Wallet[];
  /** معرّف القسم (يُشتق من العملة) للاستهداف من الفحوص. */
  id: string;
  /** بعد استرجاع ناجح (اختياري — الشاشة لا تحتاج شيئاً: الاستعلام الحي يتحدث). */
  onRestored?: (walletId: number) => void;
}

/**
 * قسم «محافظ مؤرشفة» المطوي (الموجة 5 — د3): أسفل محافظ كل عملة في
 * نظرة المحافظ، مغلق افتراضياً وعدده في العنوان. فتحه يعرض اسم كل
 * محفظة مؤرشفة وحالة أرشفتها وزر استرجاع — بلا رصيد: الرصيد الحي
 * للمؤرشفة ليس من عمل النظرة، وتاريخها يظهر في التقارير.
 *
 * الاسترجاع يرفع الأرشفة فقط (unarchiveWallet) فتعود المحفظة إلى
 * قائمة عملتها في النظرة تلقائياً بالاستعلام الحي. الفشل يُعرض داخل
 * القسم ولا يُسكت.
 */
export function ArchivedWalletsSection({ archived, id, onRestored }: Props) {
  const [error, setError] = useState(false);

  if (archived.length === 0) return null;

  const restore = async (walletId: number) => {
    setError(false);
    try {
      await unarchiveWallet(walletId);
      onRestored?.(walletId);
    } catch {
      setError(true);
    }
  };

  return (
    <Collapse title={t('wallet.archivedSection')} count={archived.length} id={id}>
      <div className="wo-archived">
        {archived.map((wallet) => (
          <div key={wallet.id} className="wo-archived-row">
            <span className="main-wallet-name">
              {wallet.name}
              <span className="wo-archived-badge">{t('wallet.archivedBadge')}</span>
            </span>
            <button
              type="button"
              className="wo-restore"
              onClick={() => restore(wallet.id)}
              aria-label={tParams('wallet.restoreName', { name: wallet.name })}
            >
              {t('common.restore')}
            </button>
          </div>
        ))}
        {error && <p className="wo-restore-error">{t('wallet.restoreFailed')}</p>}
      </div>
    </Collapse>
  );
}
