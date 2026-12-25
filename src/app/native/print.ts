import { registerPlugin } from '@capacitor/core';

/* ---------- الطباعة الأصلية — 2.32.0 (جولة سلامة البيانات والتصدير) ---------- */

/** جسر الطباعة الأصلية: NativePrintPlugin في أندرويد يفتح حوار طباعة
 *  النظام على المستند. المتصفح يبقى على window.print كما كان. */
export interface NativePrintPlugin {
  printHtml(options: { html: string; jobName?: string }): Promise<void>;
}

export const NativePrint = registerPlugin<NativePrintPlugin>('NativePrint');

/** تهريب نص للعرض داخل HTML — العنوان وحده نص حر هنا. */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** أنماط الطباعة مضمّنة — WebView الطباعة لا يرى ملفات نمط التطبيق،
 *  فهذه مرآة قواعد @media print في reports.css (2.16.0 §4.3). */
const PRINT_CSS = [
  '* { box-sizing: border-box; }',
  'body { margin: 0; color: #000; background: #fff; font-family: sans-serif; }',
  '.reports-print-view { display: block; color: #000; background: #fff; padding: 12px; }',
  '.reports-print-view h2 { font-size: 16px; margin: 14px 0 6px; }',
  '.reports-print-view h3 { font-size: 13px; margin: 10px 0 4px; }',
  '.reports-print-view table { width: 100%; border-collapse: collapse; font-size: 11px; }',
  '.reports-print-view th, .reports-print-view td { border: 1px solid #999; padding: 4px 6px; text-align: start; }',
  '.reports-print-view th { background: #eee; }',
  '.reports-print-view .rpv-header { border-bottom: 2px solid #000; padding-bottom: 6px; margin-bottom: 8px; }',
  '.reports-print-view .rpv-title { font-size: 18px; font-weight: 700; }',
  '.reports-print-view .rpv-meta { font-size: 11px; color: #444; }',
  '.reports-print-view .rpv-total td { font-weight: 700; }',
].join('\n');

/** يبني مستند الطباعة الكامل من لقطة ReportsPrintView المعروضة —
 *  اتجاه المستند يتبع لغة العرض الحالية لا اتجاهاً ثابتاً. */
export function buildPrintDocumentHtml(
  title: string,
  bodyHtml: string,
  lang: 'ar' | 'en',
): string {
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  return [
    '<!doctype html>',
    `<html dir="${dir}" lang="${lang}">`,
    '<head>',
    '<meta charset="utf-8">',
    `<title>${escapeHtml(title)}</title>`,
    `<style>${PRINT_CSS}</style>`,
    '</head>',
    '<body>',
    bodyHtml,
    '</body>',
    '</html>',
  ].join('');
}
