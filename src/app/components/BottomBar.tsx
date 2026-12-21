import { t } from '../i18n';
import '../styles/bottom-bar.css';

export type BottomBarTab =
  | 'plans'
  | 'debts'
  | 'budget'
  | 'reports';

interface Props {
  onNavigate?: (tab: BottomBarTab) => void;
  /** يفتح نافذة إضافة الحركة — زر + في القوس الأوسط (بلا زر عائم). */
  onAdd?: () => void;
}

/**
 * الشريط السفلي (الموجة 2 — القضبان والنقل): أربعة تبويبات حول قوس
 * مرتفع في الوسط يجلس عليه زر الإضافة — بلا زر عائم بعد اليوم
 * (ملاحظة المالك ٢).
 *
 * الترتيب في الشجرة [الخطط، الديون، موضع القوس، الميزانية، التقارير]
 * (إجابة المالك ٥): في العربية تظهر الخطط أقصى اليمين والتقارير أقصى
 * اليسار، وفي الإنجليزية ينعكس الترتيب تلقائياً لأن السطر يتبع اتجاه
 * اللغة بلا أي ترميز يمين/يسار.
 *
 * الشريط يعرض في الشاشة الرئيسية وحدها مع الشريط العلوي (إجابة
 * المالك ٦). طبقاته: قاعدة مسطحة بحدّ علوي مستقيم، وزر الإضافة دائرة
 * بارزة في الوسط مركزها على حدّ القاعدة (2.29.0 — الخيار ب بأمر
 * المالك: بلا قوس).
 *
 * يقرأ نصوصه من لغة العرض مباشرة (t لا useT) كالشريط العلوي: شجرة
 * التطبيق تُعاد تركيبها بتغيّر اللغة (key في App).
 */
export function BottomBar({ onNavigate, onAdd }: Props) {
  const handle = (tab: BottomBarTab) => () => onNavigate?.(tab);

  return (
    <nav className="bottom-bar">
      <div className="bar-base" aria-hidden="true" />
      <div className="bar-items">
        <button
          type="button"
          className="bar-item"
          data-tab="plans"
          onClick={handle('plans')}
        >
          {t('bottombar.plans')}
        </button>
        <button
          type="button"
          className="bar-item"
          data-tab="debts"
          onClick={handle('debts')}
        >
          {t('bottombar.debts')}
        </button>
        <div className="bar-add-slot" aria-hidden="true" />
        <button
          type="button"
          className="bar-item"
          data-tab="budget"
          onClick={handle('budget')}
        >
          {t('bottombar.budget')}
        </button>
        <button
          type="button"
          className="bar-item"
          data-tab="reports"
          onClick={handle('reports')}
        >
          {t('bottombar.reports')}
        </button>
      </div>
      <button
        type="button"
        className="bar-add"
        aria-label={t('events.addTx')}
        onClick={onAdd}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>
    </nav>
  );
}
