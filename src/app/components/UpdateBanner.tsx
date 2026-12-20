import { useSyncExternalStore } from 'react';

import { useT } from '../i18n';
import {
  acceptUpdate,
  isUpdatePending,
  subscribeToUpdate,
} from '../updateSignal';

interface Props {
  /**
   * 2.25.0: في الشاشة الرئيسية تُزاح اللافتة تحت الشريط العلوي
   * (ارتفاعه توكن --top-bar-height) كي لا تحجب مداخله الثلاثة.
   */
  belowTopBar?: boolean;
}

/**
 * لافتة تحديث التطبيق (R3 — جولة إصلاح QC 2.23.0).
 *
 * تظهر عند توفر نسخة جديدة بانتظار التطبيق (إشارة updateSignal التي
 * يغذّيها مسجّل عامل الخدمة في main.tsx). زر «حدّث الآن» يطبّق النسخة
 * ويعيد التحميل — فلا يعمل المستخدم على نسخة قديمة بلا علمه بعد اليوم.
 *
 * بلا إشارة لا تُرسَم شيئاً (بصمة صفرية على البدء الطبيعي)، وداخل APK
 * أندرويد لا يوجد عامل خدمة أصلاً فلا تظهر اللافتة هناك أبداً.
 */
export function UpdateBanner({ belowTopBar = false }: Props) {
  const pending = useSyncExternalStore(
    subscribeToUpdate,
    isUpdatePending,
  );
  const t = useT();

  if (!pending) return null;

  return (
    <div
      className={
        belowTopBar ? 'update-banner update-banner-below-top-bar' : 'update-banner'
      }
      role="status"
    >
      <span className="update-banner-text">
        {t('common.updateReady')}
      </span>
      <button
        type="button"
        className="update-banner-btn"
        onClick={acceptUpdate}
      >
        {t('common.updateNow')}
      </button>
    </div>
  );
}
