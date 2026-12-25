import { resolveServiceError, t, useLanguage } from '../i18n';
import { Capacitor } from '@capacitor/core';
import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import type { Currency } from '../../db/types';
import {
  buildAllReportsExport,
} from '../../services/reportExportService';
import {
  buildReportsCsv,
  buildReportsFilename,
  type ReportsExportBundle,
} from '../../domain/reportExport';
import { getFirstDayOfWeek } from '../../services/settingsService';
import {
  computeDateRange,
  quickRangeFullLabel,
  QUICK_DATE_RANGE_ORDER,
  type QuickDateRange,
} from '../utils/dateRange';
import { ScreenHeader } from '../components/ScreenHeader';
import { ReportsPrintView } from '../components/ReportsPrintView';
import { useAlert } from '../hooks/useAlert';
import { saveTextFile } from '../native/saveFile';
import { buildPrintDocumentHtml, NativePrint } from '../native/print';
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
  { kind: 'incomeExpense', label: t('reports.incomeExpense') },
  { kind: 'walletMovement', label: t('reports.walletMovement') },
  { kind: 'transfers', label: t('reports.transfers') },
  { kind: 'debts', label: t('reports.debts') },
];

/* ---------- شريط التصدير — مواصفة 2.16.0 (بند 5.7) ---------- */

export function ReportsScreen({ onBack, onOpenReport }: Props) {
  const { alert, alertElement } = useAlert();
  const lang = useLanguage();
  const [range, setRange] = useState<QuickDateRange>('month');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [weekStart, setWeekStart] = useState(6);
  const [busy, setBusy] = useState(false);
  const [printBundle, setPrintBundle] =
    useState<ReportsExportBundle | null>(null);

  // ع2 (2.13.0): أسبوع التصدير يتبع أول أسبوع المختار في الإعدادات.
  useEffect(() => {
    let alive = true;
    getFirstDayOfWeek().then((v) => {
      if (alive && v !== undefined) setWeekStart(v);
    });
    return () => {
      alive = false;
    };
  }, []);

  const currencies = useLiveQuery(
    () => db.table('currencies').toArray() as Promise<Currency[]>,
    [],
  );
  const decimalsByCode = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of currencies ?? []) map.set(c.code, c.decimalPlaces);
    return map;
  }, [currencies]);

  const currentRange = computeDateRange(
    range,
    customFrom,
    customTo,
    weekStart,
  );

  const buildBundle = () => {
    const hasBounds =
      currentRange.from !== undefined || currentRange.to !== undefined;
    return buildAllReportsExport(
      hasBounds
        ? { from: currentRange.from, to: currentRange.to }
        : undefined,
    );
  };

  const handleExport = async () => {
    setBusy(true);
    try {
      const bundle = await buildBundle();
      const csv = buildReportsCsv(bundle, decimalsByCode);
      // 2.32.0: الطريق الأصلي في التطبيق المثبَّت — الملف يُشارك ويُحفظ
      // عبر النظام، والمتصفح يبقى على التنزيل المباشر كما كان.
      await saveTextFile(
        csv,
        buildReportsFilename(currentRange.from, currentRange.to),
        'text/csv;charset=utf-8',
      );
    } catch (e) {
      await alert({
        message:
          e instanceof Error
            ? resolveServiceError(e.message)
            : t('common.unexpectedError'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handlePrint = async () => {
    setBusy(true);
    try {
      const bundle = await buildBundle();
      setPrintBundle(bundle);
    } finally {
      setBusy(false);
    }
  };

  // الطاولة تُصيَّر قبل استدعاء حوار الطباعة بآثر واحد، ويُعاد
  // عنوان المستند بعد انتهائه. وفي التطبيق المثبَّت (2.32.0) تُسلَّم
  // الصياغة نفسها لجسر الطباعة الأصلي بدل window.print المعطَّل في WebView.
  useEffect(() => {
    if (printBundle === null) return;
    if (Capacitor.isNativePlatform()) {
      const view = document.querySelector('.reports-print-view');
      if (view === null) {
        setPrintBundle(null);
        return;
      }
      const title = t('reports.fourReports');
      const html = buildPrintDocumentHtml(title, view.innerHTML, lang);
      void NativePrint.printHtml({ html, jobName: title })
        .catch(async () => {
          await alert({ message: t('reports.printFailed') });
        })
        .finally(() => {
          setPrintBundle(null);
        });
      return;
    }
    const previousTitle = document.title;
    document.title = t('reports.fourReports');
    const restore = () => {
      document.title = previousTitle;
      window.removeEventListener('afterprint', restore);
    };
    window.addEventListener('afterprint', restore);
    window.print();
    return () => {
      window.removeEventListener('afterprint', restore);
    };
  }, [printBundle, lang, alert]);

  return (
    <>
      <div className="main-screen">
        <ScreenHeader title={t('reports.title')} onBack={onBack} />

        <div className="main-body">
          {/* 2.16.0 (ع1) — زر واحد يخرج كل الأقسام معاً، بفترة واحدة
              يختارها المستخدم، ولا لكل عملة على حدة. */}
          <div className="reports-export-bar">
            <div className="form-select">
              <label className="form-select-label">{t('reports.exportPeriod')}</label>
              <select
                value={range}
                onChange={(e) => setRange(e.target.value as QuickDateRange)}
              >
                {QUICK_DATE_RANGE_ORDER.map((k) => (
                  <option key={k} value={k}>
                    {quickRangeFullLabel(k)}
                  </option>
                ))}
              </select>
            </div>
            {range === 'custom' && (
              <div className="reports-export-custom">
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                />
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                />
              </div>
            )}
            <div className="reports-export-actions">
              <button
                type="button"
                className="modal-btn primary"
                onClick={handleExport}
                disabled={busy}
              >
                {busy ? t('common.buildingEllipsis') : t('reports.exportAllCsv')}
              </button>
              <button
                type="button"
                className="modal-btn secondary"
                onClick={handlePrint}
                disabled={busy}
              >
                {t('reports.printPdfSystem')}
              </button>
            </div>
          </div>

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

      <ReportsPrintView bundle={printBundle} decimalsByCode={decimalsByCode} />
      {alertElement}
    </>
  );
}
