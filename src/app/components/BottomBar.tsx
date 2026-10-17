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
  const handle = (tab: BottomBarTab) => () => onNavigate?.(tab);

  return (
    <nav className="bottom-bar">
      <button type="button" className="bar-item" onClick={handle('settings')}>
        الإعدادات
      </button>
      <button type="button" className="bar-item" onClick={handle('debts')}>
        الديون
      </button>
      <div className="bar-spacer" aria-hidden="true" />
      <button type="button" className="bar-item" onClick={handle('plans')}>
        الخطط
      </button>
      <button type="button" className="bar-item" onClick={handle('reports')}>
        التقارير
      </button>
    </nav>
  );
}