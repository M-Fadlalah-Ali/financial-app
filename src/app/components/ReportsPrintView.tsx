import { createPortal } from 'react-dom';
import {
  formatCsvAmount,
  EXPORT_EVENT_TYPE_LABELS,
  EXPORT_DEBT_TYPE_LABELS,
  EXPORT_DEBT_STATUS_LABELS,
  type ReportsExportBundle,
} from '../../domain/reportExport';
import { formatDateDisplay } from '../utils/date';

interface Props {
  bundle: ReportsExportBundle | null;
  decimalsByCode: Map<string, number>;
}

function periodLabel(bundle: ReportsExportBundle | null): string {
  if (!bundle) return '';
  const { from, to } = bundle.dateRange ?? {};
  if (from === undefined && to === undefined) return 'كل الفترات';
  const parts: string[] = [];
  if (from !== undefined) parts.push(`من ${formatDateDisplay(from)}`);
  if (to !== undefined) parts.push(`إلى ${formatDateDisplay(to)}`);
  return parts.join(' ');
}

/**
 * الطاولة المطبوعة (2.16.0 §4.3) — من الحزمة نفسها التي يبني منها
 * ملف CSV فلا مصدر رقم ثانٍ. تُمَوْل إلى جسد المستند لتكون طفلاً
 * مباشراً لـbody فيصوغها قالب الطباعة وحده.
 */
export function ReportsPrintView({ bundle, decimalsByCode }: Props) {
  if (!bundle || typeof document === 'undefined') return null;

  const dec = (code: string | undefined): number =>
    (code !== undefined ? decimalsByCode.get(code) : undefined) ?? 2;

  return createPortal(
    <div className="reports-print-view">
      <div className="rpv-header">
        <div className="rpv-title">تقرير التقارير الأربعة</div>
        <div className="rpv-meta">{periodLabel(bundle)}</div>
        <div className="rpv-meta">
          طُبع في {formatDateDisplay(new Date(bundle.exportedAt).toISOString())}
        </div>
      </div>

      {bundle.incomeExpense.map((s) => (
        <section key={`ie-${s.currencyCode}`}>
          <h2>الإيرادات والمصروفات — {s.currencyCode}</h2>
          <h3>الإيرادات</h3>
          <table>
            <thead>
              <tr>
                <th>التصنيف</th>
                <th>المبلغ</th>
                <th>النسبة %</th>
              </tr>
            </thead>
            <tbody>
              {s.report.incomeRows.length === 0 && (
                <tr>
                  <td colSpan={3}>لا بيانات في هذه الفترة</td>
                </tr>
              )}
              {s.report.incomeRows.map((r) => (
                <tr key={`in-${r.categoryId ?? 'none'}`}>
                  <td>{r.categoryName}</td>
                  <td>
                    {formatCsvAmount(r.amount, dec(s.currencyCode))}
                  </td>
                  <td>
                    {Number(r.percentage.toFixed(2)).toString()}
                  </td>
                </tr>
              ))}
              <tr className="rpv-total">
                <td>الصافي (إيرادات)</td>
                <td>
                  {formatCsvAmount(
                    s.report.netIncome,
                    dec(s.currencyCode),
                  )}
                </td>
                <td />
              </tr>
            </tbody>
          </table>
          <h3>المصروفات</h3>
          <table>
            <thead>
              <tr>
                <th>التصنيف</th>
                <th>المبلغ</th>
                <th>النسبة %</th>
              </tr>
            </thead>
            <tbody>
              {s.report.expenseRows.length === 0 && (
                <tr>
                  <td colSpan={3}>لا بيانات في هذه الفترة</td>
                </tr>
              )}
              {s.report.expenseRows.map((r) => (
                <tr key={`ex-${r.categoryId ?? 'none'}`}>
                  <td>{r.categoryName}</td>
                  <td>
                    {formatCsvAmount(r.amount, dec(s.currencyCode))}
                  </td>
                  <td>
                    {Number(r.percentage.toFixed(2)).toString()}
                  </td>
                </tr>
              ))}
              <tr className="rpv-total">
                <td>الصافي (مصروفات)</td>
                <td>
                  {formatCsvAmount(
                    s.report.netExpense,
                    dec(s.currencyCode),
                  )}
                </td>
                <td />
              </tr>
            </tbody>
          </table>
        </section>
      ))}

      {bundle.walletMovements.map((s) => (
        <section key={`wm-${s.walletId}`}>
          <h2>
            حركة المحفظة — {s.walletName} ({s.currencyCode})
          </h2>
          <table>
            <thead>
              <tr>
                <th>التاريخ</th>
                <th>البيان</th>
                <th>النوع</th>
                <th>المبلغ</th>
                <th>الرصيد بعد</th>
              </tr>
            </thead>
            <tbody>
              {s.rows.length === 0 && (
                <tr>
                  <td colSpan={5}>لا بيانات في هذه الفترة</td>
                </tr>
              )}
              {s.rows.map((r, i) => {
                const typeLabel =
                  EXPORT_EVENT_TYPE_LABELS[r.event.type] ??
                  r.event.type;
                return (
                  <tr key={`m-${r.event.id ?? i}`}>
                    <td>{formatDateDisplay(r.event.date ?? '')}</td>
                    <td>{r.event.notes ?? typeLabel}</td>
                    <td>{typeLabel}</td>
                    <td>
                      {formatCsvAmount(
                        r.event.amount,
                        dec(s.currencyCode),
                      )}
                    </td>
                    <td>
                      {formatCsvAmount(
                        r.runningBalance,
                        dec(s.currencyCode),
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}

      {bundle.transfers.map((s) => (
        <section key={`tr-${s.currencyCode}`}>
          <h2>التحويلات — {s.currencyCode}</h2>
          <table>
            <thead>
              <tr>
                <th>التاريخ</th>
                <th>من</th>
                <th>إلى</th>
                <th>المبلغ</th>
                <th>الرسوم</th>
              </tr>
            </thead>
            <tbody>
              {s.rows.length === 0 && (
                <tr>
                  <td colSpan={5}>لا بيانات في هذه الفترة</td>
                </tr>
              )}
              {s.rows.map((r, i) => (
                <tr key={`t-${r.transfer.id ?? i}`}>
                  <td>
                    {formatDateDisplay(r.transfer.date ?? '')}
                  </td>
                  <td>{r.fromName}</td>
                  <td>{r.toName}</td>
                  <td>
                    {formatCsvAmount(
                      r.transfer.amount,
                      dec(s.currencyCode),
                    )}
                  </td>
                  <td>
                    {formatCsvAmount(r.feeAmount, dec(s.currencyCode))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}

      <section>
        <h2>الديون (كل الحالات)</h2>
        <table>
          <thead>
            <tr>
              <th>الشخص</th>
              <th>النوع</th>
              <th>الحالة</th>
              <th>الأصل</th>
              <th>المسدد</th>
              <th>المتبقي</th>
              <th>الاستحقاق</th>
              <th>العملة</th>
            </tr>
          </thead>
          <tbody>
            {bundle.debts.length === 0 && (
              <tr>
                <td colSpan={8}>لا بيانات</td>
              </tr>
            )}
            {bundle.debts.map((r) => (
              <tr key={`d-${r.debt.id}`}>
                <td>{r.personName}</td>
                <td>
                  {EXPORT_DEBT_TYPE_LABELS[r.debt.type] ??
                    r.debt.type}
                </td>
                <td>
                  {r.debt.isArchived
                    ? 'مؤرشف'
                    : (EXPORT_DEBT_STATUS_LABELS[r.debt.status] ??
                      r.debt.status)}
                </td>
                <td>
                  {formatCsvAmount(
                    r.debt.originalAmount,
                    dec(r.currencyCode),
                  )}
                </td>
                <td>
                  {formatCsvAmount(r.paid, dec(r.currencyCode))}
                </td>
                <td>
                  {formatCsvAmount(
                    r.debt.remainingAmount,
                    dec(r.currencyCode),
                  )}
                </td>
                <td>
                  {r.debt.dueDate !== undefined
                    ? formatDateDisplay(r.debt.dueDate)
                    : '—'}
                </td>
                <td>{r.currencyCode}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>,
    document.body,
  );
}
