import { ScreenHeader } from '../components/ScreenHeader';
import '../styles/reports.css';

export type ReportKind =
  | 'incomeExpense'
  | 'walletMovement'
  | 'transfers'
  | 'debts';

interface Props {
  onBack?: () => void;
  onOpenReport?: (kind: ReportKind) => void;
}

const REPORTS: { kind: ReportKind; label: string }[] = [
  { kind: 'incomeExpense', label: 'الإيرادات والمصروفات' },
  { kind: 'walletMovement', label: 'حركة المحفظة' },
  { kind: 'transfers', label: 'التحويلات' },
  { kind: 'debts', label: 'الديون' },
];

export function ReportsScreen({ onBack, onOpenReport }: Props) {
  return (
    <div className="main-screen">
      <ScreenHeader title="التقارير" onBack={onBack} />

      <div className="main-body">
        <div className="reports-list">
          {REPORTS.map((r) => (
            <div
              key={r.kind}
              className="reports-row"
              role="button"
              tabIndex={0}
              onClick={() => onOpenReport?.(r.kind)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onOpenReport?.(r.kind);
              }}
            >
              <span className="reports-row-label">{r.label}</span>
              <span className="reports-row-chevron" aria-hidden="true">
                <svg
                  viewBox="0 0 24 24"
                  width="16"
                  height="16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="15 18 9 12 15 6" />
                </svg>
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}