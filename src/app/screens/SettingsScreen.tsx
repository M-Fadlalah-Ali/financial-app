import { saveTextFile } from '../native/saveFile';
import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import {
  setDebtReminderDays,
  setDebtRemindersEnabled,
  getDebtReminderDays,
  isDebtRemindersEnabled,
} from '../../services/settingsService';
import {
  createEnvironmentChannel,
} from '../../services/reminderChannel';
import { setTagsEnabled } from '../../services/settingsService';
import {
  createTag,
  deleteTag,
  setTagArchived,
  updateTag,
} from '../../services/tagService';
import { TAG_COLORS } from '../../db/types';
import { useTagsEnabled } from '../hooks/useTagsEnabled';
import '../styles/tags.css';
import type {
  Category,
  CategoryType,
  Currency,
  Person,
  Wallet,
} from '../../db/types';
import {
  getCategoryRequired,
  getDefaultEventTypeSetting,
  getDefaultTransferFeeCategoryId,
  getFirstDayOfWeek,
  getLanguage,
  getThemeMode,
  setCategoryRequired,
  setDefaultEventType,
  setDefaultTransferFeeCategoryId,
  setFirstDayOfWeek,
  setLanguage,
  setThemeMode,
  type AppLanguage,
  type DefaultEventType,
  type ThemeMode,
} from '../../services/settingsService';
import { WEEK_START_OPTIONS } from '../weekDays';
import {
  archiveWallet,
  reorderWallets,
  unarchiveWallet,
} from '../../services/walletService';
import {
  archiveCurrency,
  reorderCurrencies,
  unarchiveCurrency,
} from '../../services/currencyService';
import {
  archiveCategory,
  reorderCategoriesByType,
  unarchiveCategory,
} from '../../services/categoryService';
import {
  backupToJson,
  exportBackup,
  importBackup,
  parseBackupJson,
  compareBackupVersion,
  MAX_BACKUP_FILE_BYTES,
  BACKUP_APP_VERSION,
  type BackupFile,
} from '../../services/backupService';
import {
  decryptBackupEnvelope,
  encryptBackupJson,
  envelopeToJson,
  isBackupPasswordValid,
  isEncryptedBackupEnvelope,
  type EncryptedBackupEnvelope,
} from '../../services/backupCrypto';
import { sha256Hex, verifyBackupIntegrity } from '../../services/backupIntegrity';
import { recordBackupNow } from '../../services/backupReminderService';
import {
  disableAppLock,
  isAppLockEnabled,
  isCryptoAvailable,
  setupAppLock,
  isValidPinFormat,
  verifyAppLockPin,
} from '../../services/appLockService';
import { BackupImportDialog } from '../components/BackupImportDialog';
import { CategoryDialog } from '../components/CategoryDialog';
import { CurrencyDialog } from '../components/CurrencyDialog';
import { InlineWarning } from '../components/InlineWarning';
import { Modal } from '../components/Modal';
import { PersonDialog } from '../components/PersonDialog';
import { ScreenHeader } from '../components/ScreenHeader';
import {useT, resolveServiceError, tParams} from '../i18n';
import { SortableItem } from '../components/SortableItem';
import { SortableList } from '../components/SortableList';
import { WalletDialog } from '../components/WalletDialog';
import { useAlert } from '../hooks/useAlert';
import { useConfirm } from '../hooks/useConfirm';
import { useBackHandler } from '../native/backButton';
import '../styles/settings.css';

/* الجولة 6 (2.36.0 — بأمر المالك): الأقسام الأربعة المقرّة لتقسيم
 * الإعدادات (قراءة تجربة المستخدم): الأمان والنسخ، العرض واللغة،
 * البيانات، التنبيهات. كانت الخمسة: عمومي ومحافظ وعملات وتصنيفات
 * وأشخاص — و«عمومي» صفحة طويلة مدفون فيها النسخ الاحتياطي أسفلها،
 * فتوزّع محتواها على الأقسام وصارت تبويبات البيانات الأربعة أقساماً
 * داخل قسم «البيانات». */
type Tab = 'security' | 'display' | 'data' | 'notifications';
type StatusFilter = 'active' | 'archived' | 'all';

const STATUS_KEYS: Record<StatusFilter, string> = {
  active: 'status.active',
  archived: 'status.archived',
  all: 'status.all',
};

interface Props {
  onBack?: () => void;
}

export function SettingsScreen({ onBack }: Props) {
  const [tab, setTab] = useState<Tab>('security');
  const t = useT();

  return (
    <div className="settings-screen">
      <ScreenHeader title={t('settings.title')} onBack={onBack} />

      <div className="settings-tabs">
        <button
          type="button"
          className={`settings-tab${tab === 'security' ? ' active' : ''}`}
          onClick={() => setTab('security')}
        >
          {t('settings.tab.security')}
        </button>
        <button
          type="button"
          className={`settings-tab${tab === 'display' ? ' active' : ''}`}
          onClick={() => setTab('display')}
        >
          {t('settings.tab.display')}
        </button>
        <button
          type="button"
          className={`settings-tab${tab === 'data' ? ' active' : ''}`}
          onClick={() => setTab('data')}
        >
          {t('settings.tab.data')}
        </button>
        <button
          type="button"
          className={`settings-tab${tab === 'notifications' ? ' active' : ''}`}
          onClick={() => setTab('notifications')}
        >
          {t('settings.tab.notifications')}
        </button>
      </div>

      <div className="settings-content">
        {tab === 'security' && <SecurityTab />}
        {tab === 'display' && <DisplayTab />}
        {tab === 'data' && <DataTab />}
        {tab === 'notifications' && <NotificationsTab />}
      </div>
    </div>
  );
}

/* ---------- Status filter (shared) ---------- */

function StatusFilterRow({
  value,
  onChange,
}: {
  value: StatusFilter;
  onChange: (v: StatusFilter) => void;
}) {
  const t = useT();
  return (
    <div className="settings-status-row">
      {(Object.keys(STATUS_KEYS) as StatusFilter[]).map((k) => (
        <button
          key={k}
          type="button"
          className={`settings-status-btn${
            value === k ? ' active' : ''
          }`}
          onClick={() => onChange(k)}
        >
          {t(STATUS_KEYS[k])}
        </button>
      ))}
    </div>
  );
}

/* ---------- General ---------- */

// ع3 (مواصفة 2.13.0 §3.1): قائمة الأيام من الوحدة المشتركة — المصدر
// الوحيد للاصطلاح الموحد الذي تشترك فيه شاشة الدخول والإعدادات.

const EVENT_TYPE_OPTIONS: {
  value: DefaultEventType;
  labelKey: string;
}[] = [
  { value: 'EXPENSE', labelKey: 'eventtype.expense' },
  { value: 'INCOME', labelKey: 'eventtype.income' },
  { value: 'TRANSFER', labelKey: 'eventtype.transfer' },
  { value: 'RETURN', labelKey: 'eventtype.return' },
  { value: 'LAST_USED', labelKey: 'eventtype.lastUsed' },
];

const THEME_OPTIONS: { value: ThemeMode; labelKey: string }[] = [
  { value: 'light', labelKey: 'theme.light' },
  { value: 'dark', labelKey: 'theme.dark' },
  { value: 'system', labelKey: 'theme.system' },
];


/* ============================================================
 * الجولة 6 (2.36.0): الأقسام الأربعة المقرّة — كان «عمومي» تبويباً
 * واحداً طويلاً يضم القفل والعرض واللغة والوسوم والتذكيرات والنسخ
 * الاحتياطي، فتوزّع على: الأمان والنسخ، العرض واللغة، التنبيهات،
 * و(مع تبويبات البيانات الأربعة السابقة) قسم «البيانات».
 * ============================================================ */

function SecurityTab() {
  const t = useT();
  const [loaded, setLoaded] = useState(false);
  // قفل التطبيق (مغلق ع1): الحالة المحلية تُقرأ عند التركيب.
  const [appLockEnabled, setLocalAppLockEnabled] = useState(false);
  const [appLockBusy, setAppLockBusy] = useState(false);
  // حوار تعيين الرقم السري (§3.1: إدخال + تأكيد)
  const [lockSetupOpen, setLockSetupOpen] = useState(false);
  // الجولة 4 (2.34.0 — ملاحظة المالك): حوار تغيير الرقم السري.
  const [lockChangeOpen, setLockChangeOpen] = useState(false);
  // التشفير والبصمة (ع2، ع10 — 03 §2-§3)
  const [encryptDialogOpen, setEncryptDialogOpen] = useState(false);
  const [importPasswordOpen, setImportPasswordOpen] = useState(false);
  const [pendingEnvelope, setPendingEnvelope] =
    useState<EncryptedBackupEnvelope | null>(null);
  const [fingerprintOpen, setFingerprintOpen] = useState(false);
  const [lastFingerprint, setLastFingerprint] = useState<string | null>(null);

  const [busy, setBusy] = useState<'export' | 'import' | null>(null);
  const [pendingBackup, setPendingBackup] = useState<BackupFile | null>(null);
  const [pendingBackupOld, setPendingBackupOld] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { alert, alertElement } = useAlert();
  // 2.30.0 (رفع الحجر بأمر المالك «نعم» لتأكيد أرشفة الوسم وحده)
  const { confirm, confirmElement } = useConfirm();

  useEffect(() => {
    let mounted = true;
    void isAppLockEnabled().then((lock) => {
      if (!mounted) return;
      setLocalAppLockEnabled(lock);
      setLoaded(true);
    });
    return () => {
      mounted = false;
    };
  }, []);

  if (!loaded) return null;

  /* ---- قفل التطبيق (مغلق ع1 — 02_ui_spec_2.8.0 §3.1) ---- */

  const openLockSetup = () => setLockSetupOpen(true);

  const handleAppLockToggle = async (enable: boolean) => {
    if (appLockBusy) return;
    if (!enable) {
      // الإطفاء لا يطلب الرقم الحالي (§3.1: الجلسة مفتوحة أصلاً).
      setAppLockBusy(true);
      try {
        await disableAppLock();
        setLocalAppLockEnabled(false);
      } finally {
        setAppLockBusy(false);
      }
      return;
    }
    // التشغيل: بيئة التشفير شرط (§3.2)؛ ثم حوار التعيين.
    if (!isCryptoAvailable()) {
      await alert({ message: t('lock.cryptoUnavailable') });
      return;
    }
    openLockSetup();
  };

  // الجولة 4 (2.34.0 — ملاحظة المالك): إلغاء القفل صار زراً ظاهراً
  // بتأكيد صريح، بدل خيار مدفون في القائمة المنسدلة. ولا يُطلب الرقم
  // الحالي (§3.1: الجلسة مفتوحة أصلاً — القرار الموثق منذ 2.8.0).
  const handleDisableLock = async () => {
    if (appLockBusy) return;
    const ok = await confirm({
      message: t('lock.disableConfirm'),
      danger: true,
    });
    if (!ok) return;
    setAppLockBusy(true);
    try {
      await disableAppLock();
      setLocalAppLockEnabled(false);
    } finally {
      setAppLockBusy(false);
    }
  };

  /** إظهار بصمة الملف بعد التنزيل (ع10 — 03 §3.3) وتسجيل وقت آخر نسخة. */
  const finishExport = async (fileText: string, filename: string) => {
    await saveTextFile(fileText, filename);
    await recordBackupNow();
    setLastFingerprint(await sha256Hex(fileText));
    setFingerprintOpen(true);
  };

  const handleExport = async () => {
    setBusy('export');
    try {
      const backup = await exportBackup();
      const today = new Date().toISOString().slice(0, 10);
      await finishExport(
        backupToJson(backup),
        `financial-backup-${today}.json`,
      );
    } catch (e) {
      await alert({
        message:
          e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'),
      });
    } finally {
      setBusy(null);
    }
  };

  const handleExportEncrypted = async (password: string) => {
    setBusy('export');
    try {
      const backup = await exportBackup();
      const plainJson = backupToJson(backup);
      const envelope = await encryptBackupJson(plainJson, password);
      const today = new Date().toISOString().slice(0, 10);
      await finishExport(
        envelopeToJson(envelope),
        `financial-backup-encrypted-${today}.json`,
      );
      setEncryptDialogOpen(false);
    } catch (e) {
      await alert({
        message:
          e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'),
      });
    } finally {
      setBusy(null);
    }
  };

  /** قبول نسخة مفكوكة/عادية: فحص البصمة ثم فحص الإصدار ثم العرض للتأكيد. */
  const admitBackupForImport = async (backup: BackupFile) => {
    try {
      await verifyBackupIntegrity(backup);
    } catch (e) {
      const msg = e instanceof Error ? resolveServiceError(e.message) : '';
      if (msg.toLowerCase().includes('integrity')) {
        throw new Error(t('backup.integrity.mismatch'));
      }
      throw e;
    }
    const relation = compareBackupVersion(
      backup.appVersion,
      BACKUP_APP_VERSION,
    );
    // إصدار أحدث: رفض قطعي (النص 63).
    if (relation === 'newer') {
      await alert({
        message: t('settings.backup.newerVersion', {
          v: backup.appVersion,
        }),
      });
      return;
    }
    // إصدار أقدم: تحذير النص 62 داخل نافذة التأكيد، بقرار «متابعة/إلغاء».
    setPendingBackup(backup);
    setPendingBackupOld(relation === 'older');
  };

  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    try {
      // حد الحجم المعتمد في المواصفة 03 §7.6: أقصى 100 ميجابايت.
      if (file.size > MAX_BACKUP_FILE_BYTES) {
        throw new Error(t('settings.backup.fileTooLarge'));
      }
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      // ع2: ملف مشفّر → حوار كلمة المرور قبل أي شيء آخر.
      if (isEncryptedBackupEnvelope(parsed)) {
        setPendingEnvelope(parsed);
        setImportPasswordOpen(true);
        return;
      }
      const backup = parseBackupJson(text);
      await admitBackupForImport(backup);
    } catch (err) {
      await alert({
        message:
          err instanceof Error
            ? err.message
            : t('settings.backup.invalidFile'),
      });
    }
  };

  const handleDecryptImport = async (password: string) => {
    if (!pendingEnvelope) return;
    setBusy('import');
    try {
      const plainJson = await decryptBackupEnvelope(
        pendingEnvelope,
        password,
      );
      const backup = parseBackupJson(plainJson);
      await admitBackupForImport(backup);
      setImportPasswordOpen(false);
      setPendingEnvelope(null);
    } catch (e) {
      const msg = e instanceof Error ? resolveServiceError(e.message) : '';
      if (msg.includes('Wrong password')) {
        await alert({ message: t('backup.enc.wrongPassword') });
      } else if (msg.toLowerCase().includes('integrity')) {
        await alert({ message: t('backup.integrity.mismatch') });
      } else {
        await alert({
          message:
            e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'),
        });
      }
    } finally {
      setBusy(null);
    }
  };

  const handleImportConfirm = async () => {
    if (!pendingBackup) return;
    setBusy('import');
    try {
      // نسخة الأمان التلقائية قبل الاستبدال (المواصفة 02 §4.6.6 و03 §6.12):
      // تصدير الحالة الحالية كاملة باسم financial-backup-pre-restore-….json
      // وتنزيلها، مع إعلام المستخدم (النص 64) قبل المسح.
      const safety = await exportBackup(true);
      const stamp = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const preRestoreName =
        `financial-backup-pre-restore-` +
        `${stamp.getFullYear()}-${pad(stamp.getMonth() + 1)}-` +
        `${pad(stamp.getDate())}-${pad(stamp.getHours())}-` +
        `${pad(stamp.getMinutes())}.json`;
      // لا نمسح شيئاً قبل خروج نسخة الأمان وتأكيد المستخدم أنه حفظها.
      await saveTextFile(backupToJson(safety), preRestoreName);
      // 2.32.0: نافذة تأكيد التطبيق نفسها بدل تأكيد المتصفح الأصلي —
      // حارس archiveConfirm يمنع الأخير في هذه الشاشة، والنص من القاموس.
      const saved = await confirm({
        message: t('settings.backup.preRestoreConfirm'),
      });
      if (!saved) {
        setBusy(null);
        return;
      }
      await alert({
        message: t('settings.backup.preRestoreSaved'),
      });

      await importBackup(pendingBackup);
      setPendingBackup(null);
      setPendingBackupOld(false);
      await alert({
        message: t('settings.backup.importSuccess'),
      });
      window.location.reload();
    } catch (e) {
      await alert({
        message:
          e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'),
      });
      setBusy(null);
    }
  };

  const handleImportCancel = () => {
    setPendingBackup(null);
    setPendingBackupOld(false);
  };

  return (
    <>
      <div className="settings-field">
        <label
          className="settings-field-label"
          htmlFor="gen-app-lock"
        >
          {t('lock.settingsToggle')}
        </label>
        <div className="settings-field-hint">
          {t('lock.settingsDesc')}
        </div>
        {appLockEnabled ? (
          /* الجولة 4 (2.34.0 — ملاحظة المالك): حين يكون القفل مفعّلاً
             تظهر حالته وزرّا «تغيير الرقم» و«إلغاء القفل» بوضوح، بدل
             خيار الإلغاء المدفون في قائمة منسدلة. */
          <div className="lock-manage">
            <span className="lock-manage-status">
              {t('lock.enabledStatus')}
            </span>
            <div className="lock-manage-buttons">
              <button
                type="button"
                className="modal-btn"
                onClick={() => setLockChangeOpen(true)}
                disabled={appLockBusy}
              >
                {t('lock.changeBtn')}
              </button>
              <button
                type="button"
                className="modal-btn danger"
                onClick={() => void handleDisableLock()}
                disabled={appLockBusy}
              >
                {t('lock.disableBtn')}
              </button>
            </div>
          </div>
        ) : (
          <select
            id="gen-app-lock"
            value="0"
            disabled={appLockBusy}
            onChange={(e) => void handleAppLockToggle(e.target.value === '1')}
          >
            <option value="0">{t('settings.appLock.off')}</option>
            <option value="1">{t('settings.appLock.on')}</option>
          </select>
        )}
      </div>

      <div className="settings-section-title">
        {t('settings.section.backup')}
      </div>

      <div className="settings-field">
        <div className="settings-field-hint">
          {t('settings.backup.hint')}
        </div>
        <div className="settings-backup-actions">
          <button
            type="button"
            className="settings-backup-btn"
            onClick={handleExport}
            disabled={busy !== null}
          >
            {busy === 'export' ? '...' : t('settings.backup.export')}
          </button>
          <button
            type="button"
            className="settings-backup-btn"
            onClick={() => setEncryptDialogOpen(true)}
            disabled={busy !== null}
          >
            {busy === 'export' ? '...' : t('settings.backup.exportEncrypted')}
          </button>
          <button
            type="button"
            className="settings-backup-btn"
            onClick={handleImportClick}
            disabled={busy !== null}
          >
            {busy === 'import' ? '...' : t('settings.backup.import')}
          </button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          style={{ display: 'none' }}
          onChange={handleFileSelected}
        />
      </div>

      <BackupImportDialog
        open={pendingBackup !== null}
        backup={pendingBackup}
        versionWarning={pendingBackupOld}
        onConfirm={handleImportConfirm}
        onCancel={handleImportCancel}
      />

      <AppLockSetupDialog
        open={lockSetupOpen}
        onClose={() => setLockSetupOpen(false)}
        onSaved={() => {
          setLocalAppLockEnabled(true);
          setLockSetupOpen(false);
        }}
      />

      <AppLockChangeDialog
        open={lockChangeOpen}
        onClose={() => setLockChangeOpen(false)}
      />

      <BackupEncryptDialog
        open={encryptDialogOpen}
        busy={busy === 'export'}
        onConfirm={(password) => void handleExportEncrypted(password)}
        onClose={() => setEncryptDialogOpen(false)}
      />

      <BackupPasswordDialog
        open={importPasswordOpen}
        busy={busy === 'import'}
        onConfirm={(password) => void handleDecryptImport(password)}
        onClose={() => {
          setImportPasswordOpen(false);
          setPendingEnvelope(null);
        }}
      />

      <BackupFingerprintDialog
        open={fingerprintOpen}
        fingerprint={lastFingerprint}
        onClose={() => setFingerprintOpen(false)}
      />

      {confirmElement}
      {alertElement}
    </>
  );
}

function DisplayTab() {
  const t = useT();
  const [loaded, setLoaded] = useState(false);
  const [firstDayOfWeek, setLocalFirstDayOfWeek] = useState<number | null>(null);
  const [themeMode, setLocalThemeMode] = useState<ThemeMode>('light');
  const [language, setLocalLanguage] = useState<AppLanguage>('ar');

  useEffect(() => {
    let mounted = true;
    Promise.all([
      getFirstDayOfWeek(),
      getThemeMode(),
      getLanguage(),
    ]).then(([day, theme, lang]) => {
      if (!mounted) return;
      setLocalFirstDayOfWeek(day ?? null);
      setLocalThemeMode(theme);
      setLocalLanguage(lang);
      setLoaded(true);
    });
    return () => {
      mounted = false;
    };
  }, []);

  if (!loaded) return null;

  const handleFirstDay = async (v: number) => {
    setLocalFirstDayOfWeek(v);
    await setFirstDayOfWeek(v);
  };

  const handleTheme = async (v: ThemeMode) => {
    setLocalThemeMode(v);
    await setThemeMode(v);
  };

  const handleLanguage = async (v: AppLanguage) => {
    setLocalLanguage(v);
    await setLanguage(v);
  };

  return (
    <>
      <div className="settings-field">
        <label className="settings-field-label" htmlFor="gen-theme">
          {t('settings.general.theme')}
        </label>
        <select
          id="gen-theme"
          value={themeMode}
          onChange={(e) => handleTheme(e.target.value as ThemeMode)}
        >
          {THEME_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {t(o.labelKey)}
            </option>
          ))}
        </select>
      </div>

      <div className="settings-field">
        <label className="settings-field-label" htmlFor="gen-language">
          {t('settings.language.label')}
        </label>
        <div className="settings-field-hint">
          {t('settings.language.hint')}
        </div>
        <select
          id="gen-language"
          value={language}
          onChange={(e) => handleLanguage(e.target.value as AppLanguage)}
        >
          <option value="ar">{t('settings.language.ar')}</option>
          <option value="en">{t('settings.language.en')}</option>
        </select>
      </div>

      <div className="settings-field">
        <label className="settings-field-label" htmlFor="gen-day">
          {t('settings.general.firstDayOfWeek')}
        </label>
        <select
          id="gen-day"
          value={firstDayOfWeek ?? ''}
          onChange={(e) => handleFirstDay(Number(e.target.value))}
        >
          <option value="">{t('common.choose')}</option>
          {WEEK_START_OPTIONS.map((o) => (
            <option key={o.value} value={String(o.value)}>
              {t(o.labelKey)}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}

function DataTab() {
  const t = useT();
  const [loaded, setLoaded] = useState(false);
  const [defaultEventType, setLocalDefaultEventType] =
    useState<DefaultEventType>('EXPENSE');
  const [categoryRequired, setLocalCategoryRequired] = useState(false);
  const [feeCategoryId, setLocalFeeCategoryId] = useState<number | null>(null);
  // 2.20.0 §8.3 — مفتاح الوسوم وإدارتها.
  const tagsEnabled = useTagsEnabled();
  const tagsLive = useLiveQuery(async () => {
    const [tags, events] = await Promise.all([
      db.table('tags').toArray(),
      db.table('financialEvents').toArray(),
    ]);
    const counts = new Map<number, number>();
    for (const e of events) {
      for (const id of e.tagIds ?? []) {
        counts.set(id, (counts.get(id) ?? 0) + 1);
      }
    }
    return { tags, counts };
  }, []);
  const tagsAll = tagsLive?.tags ?? [];
  const tagCounts = tagsLive?.counts ?? new Map<number, number>();
  const activeTagsList = tagsAll.filter((tg) => !tg.isArchived);
  const archivedTagsList = tagsAll.filter((tg) => tg.isArchived);
  const [tagFormOpen, setTagFormOpen] = useState(false);
  const [tagEditId, setTagEditId] = useState<number | null>(null);
  const [tagName, setTagName] = useState('');
  const [tagColor, setTagColor] = useState<string>(TAG_COLORS[0]);
  const [tagError, setTagError] = useState<string | null>(null);
  const { alert, alertElement } = useAlert();
  // 2.30.0 (رفع الحجر بأمر المالك «نعم» لتأكيد أرشفة الوسم وحده)
  const { confirm, confirmElement } = useConfirm();

  const expenseCategories = useLiveQuery(
    () =>
      db
        .table('categories')
        .filter(
          (c) =>
            !c.isArchived &&
            (c.type === 'EXPENSE' || c.type === 'BOTH'),
        )
        .toArray() as Promise<Category[]>,
    [],
  );

  useEffect(() => {
    let mounted = true;
    Promise.all([
      getDefaultEventTypeSetting(),
      getCategoryRequired(),
      getDefaultTransferFeeCategoryId(),
    ]).then(([ev, req, fee]) => {
      if (!mounted) return;
      setLocalDefaultEventType(ev);
      setLocalCategoryRequired(req);
      setLocalFeeCategoryId(fee ?? null);
      setLoaded(true);
    });
    return () => {
      mounted = false;
    };
  }, []);

  if (!loaded) return null;

  const handleEventType = async (v: DefaultEventType) => {
    setLocalDefaultEventType(v);
    await setDefaultEventType(v);
  };

  const handleCategoryRequired = async (v: boolean) => {
    setLocalCategoryRequired(v);
    await setCategoryRequired(v);
  };

  const handleFeeCategory = async (v: number | null) => {
    const oldFeeCatId = feeCategoryId;
    const newFeeCatId = v ?? undefined;

    // النص 27: قبل تغيير الافتراضي، ننذر من تعديل التغييرات التاريخية.
    if (oldFeeCatId !== undefined && newFeeCatId !== undefined) {
      const feeEvents = await db
        .table('financialEvents')
        .where('type')
        .equals('TRANSFER_FEE')
        .toArray();
      const historicalCount = feeEvents.filter(
        (e) => e.categoryId === oldFeeCatId,
      ).length;
      if (historicalCount > 0) {
        await alert({
          message: t('settings.general.feeCategory.legacyWarning', {
            n: historicalCount,
          }),
          confirmLabel: t('common.continue'),
        });
      }
    }
    setLocalFeeCategoryId(v);
    await setDefaultTransferFeeCategoryId(v ?? undefined);
  };

  return (
    <>
      <div className="settings-field">
        <label className="settings-field-label" htmlFor="gen-event-type">
          {t('settings.general.defaultEventType')}
        </label>
        <div className="settings-field-hint">
          {t('settings.general.defaultEventType.hint')}
        </div>
        <select
          id="gen-event-type"
          value={defaultEventType}
          onChange={(e) =>
            handleEventType(e.target.value as DefaultEventType)
          }
        >
          {EVENT_TYPE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {t(o.labelKey)}
            </option>
          ))}
        </select>
      </div>

      <label className="settings-field-toggle">
        <div>
          <div className="settings-field-label">
            {t('settings.general.categoryRequired')}
          </div>
          <div className="settings-field-hint">
            {t('settings.general.categoryRequired.hint')}
          </div>
        </div>
        <input
          type="checkbox"
          checked={categoryRequired}
          onChange={(e) => handleCategoryRequired(e.target.checked)}
        />
      </label>

      <div className="settings-field">
        <label className="settings-field-label" htmlFor="gen-fee-cat">
          {t('settings.general.feeCategory')}
        </label>
        <select
          id="gen-fee-cat"
          value={feeCategoryId ?? ''}
          onChange={(e) =>
            handleFeeCategory(
              e.target.value === '' ? null : Number(e.target.value),
            )
          }
        >
          <option value="">{t('common.none')}</option>
          {(expenseCategories ?? []).map((c) => (
            <option key={c.id} value={String(c.id)}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {/* 2.20.0 §8.3 — مفتاح تفعيل الوسوم (أمر المالك) */}
      <div className="settings-field-toggle">
        <div>
          <div className="settings-field-label">
            {t('tags.toggle.title')}
          </div>
          <div className="settings-field-hint">
            {t('tags.toggle.hint')}
          </div>
        </div>
        <input
          type="checkbox"
          checked={tagsEnabled}
          onChange={(e) => void setTagsEnabled(e.target.checked)}
        />
      </div>

      {/* 2.20.0 §8.1 — إدارة الوسوم */}
      {tagsEnabled && (
        <>
          <div className="settings-section-title">
            {t('tags.manageTitle')}
          </div>

          {tagsAll.length === 0 && (
            <div className="settings-field">
              <div className="settings-field-hint">{t('tags.empty')}</div>
            </div>
          )}

          {tagFormOpen && (
            <div className="tag-picker-new">
              <input
                type="text"
                className="form-input"
                value={tagName}
                maxLength={40}
                placeholder={t('tags.nameLabel')}
                onChange={(e) => setTagName(e.target.value)}
              />
              <div className="tag-color-row">
                {TAG_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={c}
                    className={
                      c === tagColor
                        ? 'tag-color-dot tag-color-picked'
                        : 'tag-color-dot'
                    }
                    style={{ background: c }}
                    onClick={() => setTagColor(c)}
                  />
                ))}
              </div>
              {tagError !== null && (
                <span className="tag-picker-error">{tagError}</span>
              )}
              <div className="tag-picker-new-actions">
                <button
                  type="button"
                  className="modal-btn primary"
                  onClick={async () => {
                    setTagError(null);
                    try {
                      if (tagEditId === null) {
                        await createTag({ name: tagName, color: tagColor });
                      } else {
                        await updateTag(tagEditId, {
                          name: tagName,
                          color: tagColor,
                        });
                      }
                      setTagFormOpen(false);
                      setTagEditId(null);
                      setTagName('');
                    } catch (err) {
                      setTagError(
                        err instanceof Error
                          ? resolveServiceError(err.message)
                          : t('common.unexpectedError'),
                      );
                    }
                  }}
                >
                  {t('tags.create')}
                </button>
                <button
                  type="button"
                  className="modal-btn secondary"
                  onClick={() => {
                    setTagFormOpen(false);
                    setTagEditId(null);
                    setTagError(null);
                  }}
                >
                  {t('common.cancel')}
                </button>
              </div>
            </div>
          )}

          {activeTagsList.length > 0 &&
            activeTagsList.map((tg) => (
              <div key={tg.id} className="tag-manage-row">
                <div className="tag-manage-main">
                  <span className="tag-manage-name">
                    <span
                      className="tag-chip-dot"
                      style={{ background: tg.color }}
                      aria-hidden="true"
                    />
                    {tg.name}
                  </span>
                  <span className="tag-manage-sub">
                    {tParams('tags.usageCount', {
                      n: tagCounts.get(tg.id) ?? 0,
                    })}
                  </span>
                </div>
                <button
                  type="button"
                  className="notif-link"
                  onClick={() => {
                    setTagEditId(tg.id);
                    setTagName(tg.name);
                    setTagColor(tg.color);
                    setTagFormOpen(true);
                  }}
                >
                  {t('common.edit')}
                </button>
                <button
                  type="button"
                  className="notif-link"
                  onClick={async () => {
                    // 2.30.0: تأكيد أرشفة الوسم باسمه — كان يؤرشف فوراً
                    const ok = await confirm({
                      message: tParams('tags.archiveConfirmName', { name: tg.name }),
                      confirmLabel: t('common.archive'),
                    });
                    if (!ok) return;
                    await setTagArchived(tg.id, true);
                  }}
                >
                  {t('common.archive')}
                </button>
                <button
                  type="button"
                  className="notif-link"
                  onClick={async () => {
                    // 2.31.0: حذف الوسم بتأكيد التطبيق نفسه — كان بتأكيد
                    // المتصفح الأصلي بلا تنسيق التطبيق.
                    const ok = await confirm({
                      message: tParams('tags.deleteConfirmName', { name: tg.name }),
                      confirmLabel: t('common.delete'),
                      danger: true,
                    });
                    if (!ok) return;
                    await deleteTag(tg.id);
                  }}
                >
                  {t('common.delete')}
                </button>
              </div>
            ))}

          {activeTagsList.length === 0 && !tagFormOpen && (
            <button
              type="button"
              className="tag-picker-add"
              onClick={() => {
                setTagEditId(null);
                setTagName('');
                setTagColor(TAG_COLORS[0]);
                setTagFormOpen(true);
              }}
            >
              {t('tags.add')}
            </button>
          )}

          {activeTagsList.length > 0 && !tagFormOpen && (
            <button
              type="button"
              className="tag-picker-add"
              onClick={() => {
                setTagEditId(null);
                setTagName('');
                setTagColor(TAG_COLORS[0]);
                setTagFormOpen(true);
              }}
            >
              {t('tags.add')}
            </button>
          )}

          {archivedTagsList.length > 0 && (
            <>
              <div className="settings-field-hint">
                {t('common.archivedF')}
              </div>
              {archivedTagsList.map((tg) => (
                <div key={tg.id} className="tag-manage-row">
                  <div className="tag-manage-main">
                    <span className="tag-manage-name">
                      <span
                        className="tag-chip-dot"
                        style={{ background: tg.color }}
                        aria-hidden="true"
                      />
                      {tg.name}
                    </span>
                    <span className="tag-manage-sub">
                      {t('tags.archiveConfirm')}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="notif-link"
                    onClick={async () => {
                      await setTagArchived(tg.id, false);
                    }}
                  >
                    {t('common.restore')}
                  </button>
                </div>
              ))}
            </>
          )}
        </>
      )}

      {/* الجولة 6 (2.36.0): تبويبات إدارة البيانات الأربعة السابقة
          صارت أقساماً داخل قسم «البيانات»، بمحتواها وعناوينها
          القائمة نفسها. */}
      <WalletsTab />
      <CurrenciesTab />
      <CategoriesTab />
      <PeopleTab />

      {confirmElement}
      {alertElement}
    </>
  );
}

function NotificationsTab() {
  const t = useT();
  const [remindersOn, setRemindersOn] = useState(true);
  const [reminderDays, setReminderDaysState] = useState(3);
  const [permState, setPermState] = useState<'granted' | 'denied' | 'default'>('default');
  const [permBusy, setPermBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void isDebtRemindersEnabled().then((on) => {
      if (alive) setRemindersOn(on);
    });
    void getDebtReminderDays().then((d) => {
      if (alive) setReminderDaysState(d);
    });
    void createEnvironmentChannel().then((ch) =>
      ch.checkPermission().then((st) => {
        if (alive) setPermState(st);
      }),
    );
    return () => {
      alive = false;
    };
  }, []);

  return (
    <>
      {/* 2.21.0 §9.3 — تذكير الديون والإشعارات */}
      <div className="settings-field-toggle">
        <div>
          <div className="settings-field-label">
            {t('reminders.toggle.title')}
          </div>
          <div className="settings-field-hint">
            {t('reminders.toggle.hint')}
          </div>
        </div>
        <input
          type="checkbox"
          checked={remindersOn}
          onChange={(e) => {
            const on = e.target.checked;
            setRemindersOn(on);
            void setDebtRemindersEnabled(on);
          }}
        />
      </div>

      {remindersOn && (
        <>
          <div className="settings-field">
            <div className="settings-field-label">
              {t('reminders.days')}
            </div>
            <select
              id="gen-reminder-days"
              value={String(reminderDays)}
              onChange={(e) => {
                const d = Number(e.target.value);
                setReminderDaysState(d);
                void setDebtReminderDays(d);
              }}
            >
              <option value="1">{t('reminders.days.1')}</option>
              <option value="3">{t('reminders.days.3')}</option>
              <option value="7">{t('reminders.days.7')}</option>
            </select>
          </div>

          <div className="settings-field">
            <div className="settings-field-label">
              {t('reminders.permission')}
            </div>
            <div className="settings-field-hint">
              {permState === 'granted'
                ? t('reminders.perm.granted')
                : permState === 'denied'
                  ? t('reminders.perm.denied')
                  : t('reminders.perm.default')}
            </div>
            {permState !== 'granted' && (
              <button
                type="button"
                className="notif-link"
                disabled={permBusy}
                onClick={async () => {
                  setPermBusy(true);
                  try {
                    const ch = await createEnvironmentChannel();
                    const st = await ch.requestPermission();
                    setPermState(st);
                  } finally {
                    setPermBusy(false);
                  }
                }}
              >
                {t('reminders.request')}
              </button>
            )}
          </div>
        </>
      )}
    </>
  );
}

/* ---------- قفل التطبيق: حوار التعيين (مغلق ع1 — §3.1) ---------- */

interface AppLockSetupDialogProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}

function AppLockSetupDialog({
  open,
  onClose,
  onSaved,
}: AppLockSetupDialogProps) {
  const t = useT();
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setPin('');
      setConfirmPin('');
      setError(null);
      setBusy(false);
    }
  }, [open]);

  useBackHandler(onClose, open);

  const normalizeDigits = (raw: string) =>
    raw
      .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660))
      .replace(/[^0-9]/g, '')
      .slice(0, 8);

  const handleSave = async () => {
    if (busy) return;
    if (!isValidPinFormat(pin)) {
      setError(t('lock.setup.invalid'));
      return;
    }
    if (pin !== confirmPin) {
      setError(t('lock.pinMismatch'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await setupAppLock(pin);
      onSaved();
    } catch {
      setError(t('lock.cryptoUnavailable'));
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;

  return (
    <Modal open={open} onClose={onClose}>
      <div className="lock-setup">
        <h2 className="lock-setup-title">{t('lock.setupTitle')}</h2>
        <p className="lock-setup-subtitle">{t('lock.setupSubtitle')}</p>

        <div className="lock-setup-fields">
          <input
            type="password"
            inputMode="numeric"
            className="lock-setup-input"
            placeholder={t('lock.setupSubtitle')}
            value={pin}
            onChange={(e) => setPin(normalizeDigits(e.target.value))}
            autoFocus
            aria-label={t('lock.setupTitle')}
          />
          <input
            type="password"
            inputMode="numeric"
            className="lock-setup-input"
            placeholder={t('lock.confirmation')}
            value={confirmPin}
            onChange={(e) => setConfirmPin(normalizeDigits(e.target.value))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleSave();
            }}
            aria-label={t('lock.confirmation')}
          />
        </div>

        {error && (
          <div className="lock-setup-error" role="alert">
            {error}
          </div>
        )}

        <div className="lock-setup-actions">
          <button type="button" className="lock-setup-btn" onClick={onClose}>
            {t('common.back')}
          </button>
          <button
            type="button"
            className="lock-setup-btn primary"
            onClick={() => void handleSave()}
            disabled={busy}
          >
            {t('lock.setup.save')}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ---------- الجولة 4 (2.34.0): حوار تغيير الرقم السري (ملاحظة المالك) ---------- */

function AppLockChangeDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const t = useT();
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setError(null);
      setBusy(false);
    }
  }, [open]);

  useBackHandler(onClose, open);

  const normalizeDigits = (raw: string) =>
    raw
      .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660))
      .replace(/[^0-9]/g, '')
      .slice(0, 8);

  const handleSave = async () => {
    if (busy) return;
    if (!isValidPinFormat(newPin)) {
      setError(t('lock.setup.invalid'));
      return;
    }
    if (newPin !== confirmPin) {
      setError(t('lock.pinMismatch'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // الرقم الحالي أولاً: تغييره بلا تحقق يفتح باباً لمن يمسك
      // الهاتف المفتوحاً.
      if (!(await verifyAppLockPin(currentPin))) {
        setError(t('lock.wrongPin'));
        return;
      }
      await setupAppLock(newPin);
      onClose();
    } catch {
      setError(t('lock.cryptoUnavailable'));
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;

  return (
    <Modal open={open} onClose={onClose}>
      <div className="lock-setup">
        <h2 className="lock-setup-title">{t('lock.changeTitle')}</h2>
        <p className="lock-setup-subtitle">{t('lock.setupSubtitle')}</p>

        <div className="lock-setup-fields">
          <input
            type="password"
            inputMode="numeric"
            className="lock-setup-input"
            placeholder={t('lock.currentPin')}
            value={currentPin}
            onChange={(e) => setCurrentPin(normalizeDigits(e.target.value))}
            autoFocus
            aria-label={t('lock.currentPin')}
          />
          <input
            type="password"
            inputMode="numeric"
            className="lock-setup-input"
            placeholder={t('lock.newPin')}
            value={newPin}
            onChange={(e) => setNewPin(normalizeDigits(e.target.value))}
            aria-label={t('lock.newPin')}
          />
          <input
            type="password"
            inputMode="numeric"
            className="lock-setup-input"
            placeholder={t('lock.confirmNewPin')}
            value={confirmPin}
            onChange={(e) => setConfirmPin(normalizeDigits(e.target.value))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleSave();
            }}
            aria-label={t('lock.confirmNewPin')}
          />
        </div>

        {error && (
          <div className="lock-setup-error" role="alert">
            {error}
          </div>
        )}

        <div className="lock-setup-actions">
          <button type="button" className="lock-setup-btn" onClick={onClose}>
            {t('common.back')}
          </button>
          <button
            type="button"
            className="lock-setup-btn primary"
            onClick={() => void handleSave()}
            disabled={busy}
          >
            {t('lock.changeBtn')}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ---------- النسخ المشفّرة والبصمة (ع2، ع10 — 03 §2-§3) ---------- */

/** حوار التصدير المشفّر: كلمة مرور + تأكيد، مع تحذير عدم الاسترداد. */
function BackupEncryptDialog({
  open,
  busy,
  onConfirm,
  onClose,
}: {
  open: boolean;
  busy: boolean;
  onConfirm: (password: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setPassword('');
      setConfirm('');
      setError(null);
    }
  }, [open]);

  useBackHandler(onClose, open);

  const submit = () => {
    if (busy) return;
    if (!isBackupPasswordValid(password)) {
      setError(t('backup.enc.short'));
      return;
    }
    if (password !== confirm) {
      setError(t('backup.enc.mismatch'));
      return;
    }
    onConfirm(password);
  };

  if (!open) return null;
  return (
    <Modal open={open} onClose={onClose}>
      <div className="lock-setup">
        <h2 className="lock-setup-title">{t('backup.enc.title')}</h2>
        <p className="lock-setup-subtitle">{t('backup.enc.desc')}</p>
        <div className="lock-setup-fields">
          <input
            type="password"
            className="lock-setup-input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t('backup.enc.password')}
            autoFocus
            aria-label={t('backup.enc.password')}
          />
          <input
            type="password"
            className="lock-setup-input"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submit();
            }}
            placeholder={t('backup.enc.confirm')}
            aria-label={t('backup.enc.confirm')}
          />
        </div>
        {error && (
          <div className="lock-setup-error" role="alert">
            {error}
          </div>
        )}
        <div className="lock-setup-actions">
          <button type="button" className="lock-setup-btn" onClick={onClose}>
            {t('common.back')}
          </button>
          <button
            type="button"
            className="lock-setup-btn primary"
            onClick={submit}
            disabled={busy}
          >
            {t('backup.enc.exportBtn')}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** حوار كلمة المرور لملف مشفّر قيد الاستيراد (ع2 — 03 §2). */
function BackupPasswordDialog({
  open,
  busy,
  onConfirm,
  onClose,
}: {
  open: boolean;
  busy: boolean;
  onConfirm: (password: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  const [password, setPassword] = useState('');

  useEffect(() => {
    if (open) setPassword('');
  }, [open]);

  useBackHandler(onClose, open);

  const submit = () => {
    if (busy || password === '') return;
    onConfirm(password);
  };

  if (!open) return null;
  return (
    <Modal open={open} onClose={onClose}>
      <div className="lock-setup">
        <h2 className="lock-setup-title">{t('backup.enc.encryptedFile')}</h2>
        <div className="lock-setup-fields">
          <input
            type="password"
            className="lock-setup-input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submit();
            }}
            placeholder={t('backup.enc.password')}
            autoFocus
            aria-label={t('backup.enc.password')}
          />
        </div>
        <div className="lock-setup-actions">
          <button type="button" className="lock-setup-btn" onClick={onClose}>
            {t('common.back')}
          </button>
          <button
            type="button"
            className="lock-setup-btn primary"
            onClick={submit}
            disabled={busy}
          >
            {t('backup.enc.decryptBtn')}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** حوار بصمة الملف بعد التصدير (ع10 — 03 §3.3). */
function BackupFingerprintDialog({
  open,
  fingerprint,
  onClose,
}: {
  open: boolean;
  fingerprint: string | null;
  onClose: () => void;
}) {
  const t = useT();
  useBackHandler(onClose, open);
  if (!open) return null;
  return (
    <Modal open={open} onClose={onClose}>
      <div className="lock-setup">
        <h2 className="lock-setup-title">{t('backup.fingerprint.title')}</h2>
        <p className="lock-setup-subtitle">{t('backup.fingerprint.desc')}</p>
        <div className="fingerprint-box" dir="ltr">
          {fingerprint}
        </div>
        <div className="lock-setup-actions">
          <button
            type="button"
            className="lock-setup-btn primary"
            onClick={onClose}
          >
            {t('backup.fingerprint.close')}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ---------- Wallets ---------- */

function WalletsTab() {
  const t = useT();
  const wallets = useLiveQuery(
    () => db.table('wallets').toArray() as Promise<Wallet[]>,
    [],
  );
  const currencies = useLiveQuery(
    () => db.table('currencies').toArray() as Promise<Currency[]>,
    [],
  );
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Wallet | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [error, setError] = useState<string | null>(null);

  if (wallets === undefined || currencies === undefined) return null;

  const currencyById = new Map(currencies.map((c) => [c.id, c]));

  const filtered = wallets
    .filter((w) => {
      if (statusFilter === 'active') return !w.isArchived;
      if (statusFilter === 'archived') return w.isArchived;
      return true;
    })
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const ids = filtered.map((w) => w.id);

  const openAdd = () => {
    setEditing(null);
    setDialogOpen(true);
  };

  const openEdit = (w: Wallet) => {
    setEditing(w);
    setDialogOpen(true);
  };

  const closeDialog = () => {
    setDialogOpen(false);
    setEditing(null);
  };

  const handleReorder = async (orderedIds: number[]) => {
    setError(null);
    try {
      await reorderWallets(orderedIds, statusFilter);
    } catch (e) {
      setError(e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'));
    }
  };

  const handleArchiveToggle = async (w: Wallet) => {
    setError(null);
    try {
      if (w.isArchived) await unarchiveWallet(w.id);
      else await archiveWallet(w.id);
    } catch (e) {
      setError(e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'));
    }
  };

  return (
    <>
      <div className="settings-section-title">
        {t('settings.section.wallets')}
      </div>

      <StatusFilterRow value={statusFilter} onChange={setStatusFilter} />

      {error !== null && <InlineWarning>{error}</InlineWarning>}

      {filtered.length === 0 ? (
        <div className="settings-empty">
          {t('settings.empty.wallets')}
        </div>
      ) : (
        <SortableList ids={ids} onReorder={handleReorder}>
          <div className="settings-list">
            {filtered.map((w) => {
              const currency = currencyById.get(w.currencyId);
              return (
                <SortableItem
                  key={w.id}
                  id={w.id}
                  className="settings-row"
                  onClick={() => openEdit(w)}
                >
                  <div className="settings-row-main">
                    <div className="settings-row-title">{w.name}</div>
                    <div className="settings-row-subtitle">
                      {w.isArchived
                        ? t('common.archivedF')
                        : t('common.activeF')}{' '}
                      ·{' '}
                      {currency?.name ?? '—'}
                      {w.allowNegative ? ` ${t('wallet.allowNegative')}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="settings-row-action"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleArchiveToggle(w);
                    }}
                  >
                    {w.isArchived
                      ? t('common.restore')
                      : t('common.archive')}
                  </button>
                </SortableItem>
              );
            })}
          </div>
        </SortableList>
      )}

      <button
        type="button"
        className="settings-floating-add"
        onClick={openAdd}
      >
        {t('wallet.add')}
      </button>

      <WalletDialog
        open={dialogOpen}
        wallet={editing}
        onClose={closeDialog}
      />
    </>
  );
}

/* ---------- Currencies ---------- */

function CurrenciesTab() {
  const t = useT();
  const currencies = useLiveQuery(
    () => db.table('currencies').toArray() as Promise<Currency[]>,
    [],
  );
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Currency | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [error, setError] = useState<string | null>(null);

  if (currencies === undefined) return null;

  const filtered = currencies
    .filter((c) => {
      if (statusFilter === 'active') return !c.isArchived;
      if (statusFilter === 'archived') return c.isArchived;
      return true;
    })
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const ids = filtered.map((c) => c.id);

  const openAdd = () => {
    setEditing(null);
    setDialogOpen(true);
  };

  const openEdit = (c: Currency) => {
    setEditing(c);
    setDialogOpen(true);
  };

  const closeDialog = () => {
    setDialogOpen(false);
    setEditing(null);
  };

  const handleReorder = async (orderedIds: number[]) => {
    setError(null);
    try {
      await reorderCurrencies(orderedIds, statusFilter);
    } catch (e) {
      setError(e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'));
    }
  };

  const handleArchiveToggle = async (c: Currency) => {
    setError(null);
    try {
      if (c.isArchived) await unarchiveCurrency(c.id);
      else await archiveCurrency(c.id);
    } catch (e) {
      setError(e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'));
    }
  };

  return (
    <>
      <div className="settings-section-title">
        {t('settings.section.currencies')}
      </div>

      <StatusFilterRow value={statusFilter} onChange={setStatusFilter} />

      {error !== null && <InlineWarning>{error}</InlineWarning>}

      {filtered.length === 0 ? (
        <div className="settings-empty">
          {t('settings.empty.currencies')}
        </div>
      ) : (
        <SortableList ids={ids} onReorder={handleReorder}>
          <div className="settings-list">
            {filtered.map((c) => (
              <SortableItem
                key={c.id}
                id={c.id}
                className="settings-row"
                onClick={() => openEdit(c)}
              >
                <div className="settings-row-main">
                  <div className="settings-row-title">{c.name}</div>
                  <div className="settings-row-subtitle">
                    {c.code} · {t('currency.decimals', { n: c.decimalPlaces })}
                    {c.isPrimary ? ` ${t('currency.primary')}` : ''}
                    {c.isArchived ? ` ${t('common.archivedF')}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  className="settings-row-action"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleArchiveToggle(c);
                  }}
                >
                  {c.isArchived
                    ? t('common.restore')
                    : t('common.archive')}
                </button>
              </SortableItem>
            ))}
          </div>
        </SortableList>
      )}

      <button
        type="button"
        className="settings-floating-add"
        onClick={openAdd}
      >
        {t('currency.add')}
      </button>

      <CurrencyDialog
        open={dialogOpen}
        currency={editing}
        onClose={closeDialog}
      />
    </>
  );
}

/* ---------- Categories ---------- */

function CategoriesTab() {
  const t = useT();
  const categories = useLiveQuery(
    () => db.table('categories').toArray() as Promise<Category[]>,
    [],
  );
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [error, setError] = useState<string | null>(null);
  const [defaultFeeCategoryId, setDefaultFeeCategoryId] = useState<
    number | null
  >(null);

  useEffect(() => {
    let mounted = true;
    getDefaultTransferFeeCategoryId().then((id) => {
      if (mounted) setDefaultFeeCategoryId(id ?? null);
    });
    return () => {
      mounted = false;
    };
  }, []);

  if (categories === undefined) return null;

  const openAdd = () => {
    setEditing(null);
    setDialogOpen(true);
  };

  const openEdit = (c: Category) => {
    setEditing(c);
    setDialogOpen(true);
  };

  const closeDialog = () => {
    setDialogOpen(false);
    setEditing(null);
  };

  const handleReorder = async (
    type: CategoryType,
    orderedIds: number[],
  ) => {
    setError(null);
    try {
      await reorderCategoriesByType(type, orderedIds, statusFilter);
    } catch (e) {
      setError(e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'));
    }
  };

  const handleArchiveToggle = async (c: Category) => {
    setError(null);
    try {
      // النص 25: تصنيف الرسوم الافتراضي لا يُرشف قبل تحديد بديل.
      if (!c.isArchived && c.id === defaultFeeCategoryId) {
        setError(t('settings.categories.feeDefaultWarning'));
        return;
      }
      if (c.isArchived) await unarchiveCategory(c.id);
      else await archiveCategory(c.id);
    } catch (e) {
      setError(e instanceof Error ? resolveServiceError(e.message) : t('common.unexpectedError'));
    }
  };

  const renderSection = (title: string, type: CategoryType) => {
    const list = categories
      .filter((c) => c.type === type)
      .filter((c) => {
        if (statusFilter === 'active') return !c.isArchived;
        if (statusFilter === 'archived') return c.isArchived;
        return true;
      })
      .sort((a, b) => a.sortOrder - b.sortOrder);

    const sectionIds = list.map((c) => c.id);

    return (
      <div className="settings-category-section">
        <div className="settings-section-title">{title}</div>
        {list.length === 0 ? (
          <div className="settings-empty">
            {t('settings.empty.categories')}
          </div>
        ) : (
          <SortableList
            ids={sectionIds}
            onReorder={(orderedIds) => handleReorder(type, orderedIds)}
          >
            <div className="settings-list">
              {list.map((c) => (
                <SortableItem
                  key={c.id}
                  id={c.id}
                  className="settings-row"
                  onClick={() => openEdit(c)}
                >
                  <div className="settings-row-main">
                    <div className="settings-row-title">{c.name}</div>
                    {c.isArchived && (
                      <div className="settings-row-subtitle">
                        {t('common.archivedM')}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    className="settings-row-action"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleArchiveToggle(c);
                    }}
                  >
                    {c.isArchived
                      ? t('common.restore')
                      : t('common.archive')}
                  </button>
                </SortableItem>
              ))}
            </div>
          </SortableList>
        )}
      </div>
    );
  };

  return (
    <>
      <div className="settings-section-title">
        {t('settings.section.categories')}
      </div>

      <StatusFilterRow value={statusFilter} onChange={setStatusFilter} />

      {error !== null && <InlineWarning>{error}</InlineWarning>}

      {renderSection(t('category.expense'), 'EXPENSE')}
      {renderSection(t('category.income'), 'INCOME')}
      {renderSection(t('category.both'), 'BOTH')}

      <button
        type="button"
        className="settings-floating-add"
        onClick={openAdd}
      >
        {t('category.add')}
      </button>

      <CategoryDialog
        open={dialogOpen}
        category={editing}
        isDefaultFeeCategory={
          editing ? editing.id === defaultFeeCategoryId : false
        }
        onClose={closeDialog}
      />
    </>
  );
}

/* ---------- People ---------- */

function PeopleTab() {
  const t = useT();
  const people = useLiveQuery(
    () => db.table('people').toArray() as Promise<Person[]>,
    [],
  );
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Person | null>(null);

  if (people === undefined) return null;

  const sorted = [...people].sort((a, b) =>
    a.name.localeCompare(b.name, 'ar'),
  );

  const openAdd = () => {
    setEditing(null);
    setDialogOpen(true);
  };

  const openEdit = (p: Person) => {
    setEditing(p);
    setDialogOpen(true);
  };

  const closeDialog = () => {
    setDialogOpen(false);
    setEditing(null);
  };

  return (
    <>
      <div className="settings-section-title">
        {t('settings.section.people')}
      </div>
      {sorted.length === 0 ? (
        <div className="settings-empty">{t('settings.empty.people')}</div>
      ) : (
        <div className="settings-list">
          {sorted.map((p) => (
            <div
              key={p.id}
              className="settings-row"
              role="button"
              tabIndex={0}
              onClick={() => openEdit(p)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') openEdit(p);
              }}
              style={{ cursor: 'pointer' }}
            >
              <div className="settings-row-main">
                <div className="settings-row-title">{p.name}</div>
                {p.isArchived && (
                  <div className="settings-row-subtitle">
                    {t('common.archivedM')}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      <button
        type="button"
        className="settings-floating-add"
        onClick={openAdd}
      >
        {t('person.add')}
      </button>

      <PersonDialog
        open={dialogOpen}
        person={editing}
        onClose={closeDialog}
      />
    </>
  );
}