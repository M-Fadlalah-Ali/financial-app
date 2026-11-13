import { useT } from '../i18n';
import '../styles/screen-header.css';

interface Props {
  title: string;
  onBack?: () => void;
}

export function ScreenHeader({ title, onBack }: Props) {
  const t = useT();
  return (
    <div className="screen-header">
      {onBack !== undefined && (
        <button
          type="button"
          className="screen-header-back"
          onClick={onBack}
          aria-label={t('common.back')}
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
            <line x1="5" y1="12" x2="19" y2="12" />
            <polyline points="12 5 19 12 12 19" />
          </svg>
        </button>
      )}
      <div className="screen-header-title">{title}</div>
    </div>
  );
}