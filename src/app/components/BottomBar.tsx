import { useT } from '../i18n';
import '../styles/bottom-bar.css';

export type BottomBarTab =
  | 'settings'
  | 'debts'
  | 'plans'
  | 'reports';

interface Props {
  onNavigate?: (tab: BottomBarTab) => void;
}

export function BottomBar({ onNavigate }: Props) {
  const t = useT();
  const handle = (tab: BottomBarTab) => () => onNavigate?.(tab);

  return (
    <nav className="bottom-bar">
      <button type="button" className="bar-item" onClick={handle('settings')}>
        {t('bottombar.settings')}
      </button>
      <button type="button" className="bar-item" onClick={handle('debts')}>
        {t('bottombar.debts')}
      </button>
      <div className="bar-spacer" aria-hidden="true" />
      <button type="button" className="bar-item" onClick={handle('plans')}>
        {t('bottombar.plans')}
      </button>
      <button type="button" className="bar-item" onClick={handle('reports')}>
        {t('bottombar.reports')}
      </button>
    </nav>
  );
}
