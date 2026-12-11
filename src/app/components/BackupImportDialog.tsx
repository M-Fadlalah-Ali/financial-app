import { Modal } from './Modal';
import { InlineWarning } from './InlineWarning';
import {
  getBackupCounts,
  type BackupFile,
} from '../../services/backupService';

interface Props {
  open: boolean;
  backup: BackupFile | null;
  /** صحيح عندما يكون إصدار الملف أقدم من إصدار التطبيق (تحذير النص 62). */
  versionWarning?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

const LABELS: Record<string, string> = {
  currencies: 'العملات',
  wallets: 'المحافظ',
  categories: 'التصنيفات',
  people: 'الأشخاص',
  settings: 'الإعدادات',
  financialEvents: 'الحركات المالية',
  debts: 'الديون',
  debtPayments: 'دفعات الديون',
  financialPlans: 'الخطط المالية',
  planPayments: 'دفعات الخطط',
};

export function BackupImportDialog({
  open,
  backup,
  versionWarning = false,
  onConfirm,
  onCancel,
}: Props) {
  if (!backup) return null;
  const counts = getBackupCounts(backup);

  return (
    <Modal open={open} onClose={onCancel} title="استيراد نسخة احتياطية">
      <div className="modal-body">
        <p style={{ margin: 0, fontSize: 15 }}>
          سيتم استبدال كل البيانات الحالية بمحتوى هذه النسخة
          الاحتياطية. لا يمكن التراجع.
        </p>

        <div className="backup-counts">
          <div className="backup-counts-row">
            <span className="backup-counts-label">إصدار الملف</span>
            <span className="backup-counts-value">
              {backup.appVersion}
            </span>
          </div>
          <div className="backup-counts-row">
            <span className="backup-counts-label">تاريخ التصدير</span>
            <span className="backup-counts-value">
              {backup.exportedAt.slice(0, 10)}
            </span>
          </div>
        </div>

        {versionWarning && (
          <InlineWarning>
            هذه النسخة من إصدار أقدم. تُستكمل الحقول الناقصة بقيمها
            الافتراضية عند الاستيراد (مثلاً أعلام الأرشفة وترتيب العرض)،
            وما هو موجود لا يُمسّ.
          </InlineWarning>
        )}

        <div className="settings-section-title">محتوى النسخة</div>

        <div className="backup-counts">
          {Object.entries(counts).map(([k, v]) => (
            <div key={k} className="backup-counts-row">
              <span className="backup-counts-label">
                {LABELS[k] ?? k}
              </span>
              <span className="backup-counts-value">{v}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="modal-footer">
        <button
          type="button"
          className={versionWarning ? 'modal-btn primary' : 'modal-btn danger'}
          onClick={onConfirm}
        >
          {versionWarning ? 'متابعة' : 'استيراد'}
        </button>
        <button
          type="button"
          className="modal-btn secondary"
          onClick={onCancel}
        >
          إلغاء
        </button>
      </div>
    </Modal>
  );
}