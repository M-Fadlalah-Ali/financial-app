import { t, tParams, toDisplayDigits } from '../i18n';
import '../styles/top-bar.css';

interface Props {
  /** عدد التنبيهات المستحقة — تظهر شارة على الجرس ما دام أكبر من صفر. */
  notifCount: number;
  onOpenSettings?: () => void;
  onOpenNotifications?: () => void;
  onOpenSearch?: () => void;
}

/**
 * الشريط العلوي (الموجة 2 — القضبان والنقل): اسم التطبيق في بداية
 * السطر وثلاثة مداخل في نهايته بأيقوناتها وحدها — بلا اسم مكتوب قبلها
 * ولا بعدها (ملاحظة المالك ١) — أسماؤها لقارئ الشاشة فقط (aria-label).
 *
 * ترتيب المداخل في الشجرة [الإعدادات، التنبيهات، البحث]، فيجلس الترس
 * بجوار الاسم ويقع البحث عند الطرف في الاتجاهين: العربية تعرض الاسم
 * يميناً والمداخل يساراً، والإنجليزية تعكس ذلك تلقائياً لأن كل المواضع
 * هنا تتبع اتجاه السطر بلا ترميز يمين/يسار.
 *
 * الشريط يعرض في الشاشة الرئيسية وحدها مع الشريط السفلي (إجابة المالك ٦)؛
 * الشاشات الأخرى تحتفظ برأسها الخاص وزر الرجوع (ScreenHeader).
 *
 * يقرأ نصوصه من لغة العرض مباشرة (t لا useT) كشارة الموجة 1: شجرة
 * التطبيق تُعاد تركيبها بتغيّر اللغة (key في App) فيُرسم الشريط
 * بلغتها الجديدة، ويبقى قابلاً للاختبار بكلتا اللغتين في بيئة node.
 */
export function TopBar({
  notifCount,
  onOpenSettings,
  onOpenNotifications,
  onOpenSearch,
}: Props) {
  return (
    <header className="top-bar">
      <h1 className="top-bar-title">{t('topbar.appName')}</h1>
      <div className="top-bar-actions">
        <button
          type="button"
          className="top-bar-action top-bar-settings"
          onClick={onOpenSettings}
          aria-label={t('settings.title')}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>
        <button
          type="button"
          className="top-bar-action top-bar-bell"
          onClick={onOpenNotifications}
          aria-label={
            notifCount > 0
              ? tParams('topbar.notificationsCount', {
                  n: toDisplayDigits(String(notifCount)),
                })
              : t('notifications.opener')
          }
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
            <path d="M13.7 21a2 2 0 0 1-3.4 0" />
          </svg>
          {notifCount > 0 && (
            /* الموجة 4 (د1): عرض العدد بسقف 99+ — الاسم لقارئ الشاشة
               يبقى على العدد الحقيقي الكامل (أسفل هذا العنصر). */
            <span className="top-bar-badge" aria-hidden="true">
              {toDisplayDigits(
                notifCount > 99 ? '99+' : String(notifCount),
              )}
            </span>
          )}
        </button>
        <button
          type="button"
          className="top-bar-action top-bar-search"
          onClick={onOpenSearch}
          aria-label={t('search.title')}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <line x1="21" y1="21" x2="16.5" y2="16.5" />
          </svg>
        </button>
      </div>
    </header>
  );
}
