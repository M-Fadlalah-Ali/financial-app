import { t } from '../i18n';
import type { WalletsGroup } from '../hooks/useWalletsOverview';

interface Props {
  /** أقسام العملة في نظرة المحافظ: المؤرشفة منها تُحصى هنا فقط. */
  groups: WalletsGroup[];
  /**
   * overview: النظرة نفسها وفيها قسم «محافظ مؤرشفة».
   * home: بطاقة المحافظ على الرئيسية، ولا قسم فيها فيُوجَّه المستخدم
   * إلى الإعدادات.
   */
  place: 'overview' | 'home';
}

/**
 * رسالة «لا محافظ نشطة» (2.30.0 — بأمر المالك: «نعم»): حين تكون كل
 * المحافظ مؤرشفة لا يصح أن يُقال «لا توجد محافظ، أنشئ واحدة» والمؤرشفة
 * موجودة تحتها؛ فتُذكر الحقيقة ويُشار إلى طريق الاسترجاع. والمحافظ
 * المؤرشفة تحت عملة مؤرشفة لا تُحسب (لا تُعرض بقرار المالك)، فتبقى
 * الرسالة العامة.
 */
export function WalletsEmptyHint({ groups, place }: Props) {
  const allArchived = groups.some((group) => group.archived.length > 0);
  const key =
    allArchived && place === 'overview'
      ? 'wallet.allArchivedHint'
      : allArchived && place === 'home'
      ? 'wallet.allArchivedHomeHint'
      : 'wallet.noneHint';
  return (
    <div className="empty-state">
      <p>{t(key)}</p>
    </div>
  );
}
