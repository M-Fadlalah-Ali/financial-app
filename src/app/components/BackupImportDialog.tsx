import { t } from '../i18n';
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

const LABELS = (key: string): string => ({
  currencies: t('common.currencies'),
  wallets: t('common.wallets'),
  categories: t('common.categories'),
  people: t('common.people'),
  settings: t('common.settings'),
  financialEvents: t('backup.financialEvents'),
  debts: t('reports.debts'),
  debtPayments: t('backup.debtPayments'),
  financialPlans: t('plan.financialPlans'),
  planPayments: t('backup.planPayments'),
} as Record<string, string>)[key];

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
    <Modal open={open} onClose={onCancel} title={t('backup.importTitle')}>
      <div className="modal-body">
        <p style={{ margin: 0, fontSize: 15 }}>
          {t('backup.replaceWarnFull')}
        </p>

        <div className="backup-counts">
          <div className="backup-counts-row">
            <span className="backup-counts-label">{t('reports.fileVersion')}</span>
            <span className="backup-counts-value">
              {backup.appVersion}
            </span>
          </div>
          <div className="backup-counts-row">
            <span className="backup-counts-label">{t('reports.exportedAt')}</span>
            <span className="backup-counts-value">
              {backup.exportedAt.slice(0, 10)}
            </span>
          </div>
        </div>

        {versionWarning && (
          <InlineWarning>
            {t('backup.olderFull')}
          </InlineWarning>
        )}

        <div className="settings-section-title">{t('backup.content')}</div>

        <div className="backup-counts">
          {Object.entries(counts).map(([k, v]) => (
            <div key={k} className="backup-counts-row">
              <span className="backup-counts-label">
                {LABELS(k) ?? k}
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
          {versionWarning ? t('common.continue') : t('backup.import')}
        </button>
        <button
          type="button"
          className="modal-btn secondary"
          onClick={onCancel}
        >
          {t('common.cancel')}
        </button>
      </div>
    </Modal>
  );
}