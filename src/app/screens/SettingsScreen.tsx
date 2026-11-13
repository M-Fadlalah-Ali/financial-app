import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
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
import { BackupImportDialog } from '../components/BackupImportDialog';
import { CategoryDialog } from '../components/CategoryDialog';
import { CurrencyDialog } from '../components/CurrencyDialog';
import { InlineWarning } from '../components/InlineWarning';
import { PersonDialog } from '../components/PersonDialog';
import { ScreenHeader } from '../components/ScreenHeader';
import { useT } from '../i18n';
import { SortableItem } from '../components/SortableItem';
import { SortableList } from '../components/SortableList';
import { WalletDialog } from '../components/WalletDialog';
import { useAlert } from '../hooks/useAlert';
import '../styles/settings.css';

type Tab = 'general' | 'wallets' | 'currencies' | 'categories' | 'people';
type StatusFilter = 'active' | 'archived' | 'all';

const STATUS_LABELS: Record<StatusFilter, string> = {
  active: 'نشط',
  archived: 'مؤرشف',
  all: 'الكل',
};

interface Props {
  onBack?: () => void;
}

export function SettingsScreen({ onBack }: Props) {
  const [tab, setTab] = useState<Tab>('general');
  const t = useT();

  return (
    <div className="settings-screen">
      <ScreenHeader title={t('settings.title')} onBack={onBack} />

      <div className="settings-tabs">
        <button
          type="button"
          className={`settings-tab${tab === 'general' ? ' active' : ''}`}
          onClick={() => setTab('general')}
        >
          عمومي
        </button>
        <button
          type="button"
          className={`settings-tab${tab === 'wallets' ? ' active' : ''}`}
          onClick={() => setTab('wallets')}
        >
          محافظ
        </button>
        <button
          type="button"
          className={`settings-tab${tab === 'currencies' ? ' active' : ''}`}
          onClick={() => setTab('currencies')}
        >
          عملات
        </button>
        <button
          type="button"
          className={`settings-tab${tab === 'categories' ? ' active' : ''}`}
          onClick={() => setTab('categories')}
        >
          تصنيفات
        </button>
        <button
          type="button"
          className={`settings-tab${tab === 'people' ? ' active' : ''}`}
          onClick={() => setTab('people')}
        >
          أشخاص
        </button>
      </div>

      <div className="settings-content">
        {tab === 'general' && <GeneralTab />}
        {tab === 'wallets' && <WalletsTab />}
        {tab === 'currencies' && <CurrenciesTab />}
        {tab === 'categories' && <CategoriesTab />}
        {tab === 'people' && <PeopleTab />}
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
  return (
    <div className="settings-status-row">
      {(Object.keys(STATUS_LABELS) as StatusFilter[]).map((k) => (
        <button
          key={k}
          type="button"
          className={`settings-status-btn${
            value === k ? ' active' : ''
          }`}
          onClick={() => onChange(k)}
        >
          {STATUS_LABELS[k]}
        </button>
      ))}
    </div>
  );
}

/* ---------- General ---------- */

const DAY_OPTIONS: { value: number; label: string }[] = [
  { value: 6, label: 'السبت' },
  { value: 0, label: 'الأحد' },
  { value: 1, label: 'الاثنين' },
  { value: 2, label: 'الثلاثاء' },
  { value: 3, label: 'الأربعاء' },
  { value: 4, label: 'الخميس' },
  { value: 5, label: 'الجمعة' },
];

const EVENT_TYPE_OPTIONS: { value: DefaultEventType; label: string }[] = [
  { value: 'EXPENSE', label: 'مصروف' },
  { value: 'INCOME', label: 'إيراد' },
  { value: 'TRANSFER', label: 'تحويل' },
  { value: 'RETURN', label: 'مرتجع' },
  { value: 'LAST_USED', label: 'آخر نوع مستخدم' },
];

const THEME_OPTIONS: { value: ThemeMode; label: string }[] = [
  { value: 'light', label: 'نهاري' },
  { value: 'dark', label: 'ليلي' },
  { value: 'system', label: 'النظام' },
];

function GeneralTab() {
  const t = useT();
  const [loaded, setLoaded] = useState(false);
  const [defaultEventType, setLocalDefaultEventType] =
    useState<DefaultEventType>('EXPENSE');
  const [categoryRequired, setLocalCategoryRequired] = useState(false);
  const [feeCategoryId, setLocalFeeCategoryId] = useState<number | null>(null);
  const [firstDayOfWeek, setLocalFirstDayOfWeek] = useState<number | null>(null);
  const [themeMode, setLocalThemeMode] = useState<ThemeMode>('light');
  const [language, setLocalLanguage] = useState<AppLanguage>('ar');

  const [busy, setBusy] = useState<'export' | 'import' | null>(null);
  const [pendingBackup, setPendingBackup] = useState<BackupFile | null>(null);
  const [pendingBackupOld, setPendingBackupOld] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { alert, alertElement } = useAlert();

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
      getFirstDayOfWeek(),
      getThemeMode(),
      getLanguage(),
    ]).then(([ev, req, fee, day, theme, lang]) => {
      if (!mounted) return;
      setLocalDefaultEventType(ev);
      setLocalCategoryRequired(req);
      setLocalFeeCategoryId(fee ?? null);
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
          message: `يوجد ${historicalCount} من حركات رسوم التحويل القديمة مصنَّفة تحت تصنيفات أخرى. هذه الحركات لن تتغير. هل تريد المتابعة؟`,
          confirmLabel: 'متابعة',
        });
      }
    }
    setLocalFeeCategoryId(v);
    await setDefaultTransferFeeCategoryId(v ?? undefined);
  };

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

  /** يحوّل النسخة إلى ملف وينزّلها. مشتركة بين التصدير اليدوي ونسخة الأمان. */
  const downloadBackupJson = (backup: BackupFile, filename: string) => {
    const json = backupToJson(backup);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExport = async () => {
    setBusy('export');
    try {
      const backup = await exportBackup();
      const today = new Date().toISOString().slice(0, 10);
      downloadBackupJson(backup, `financial-backup-${today}.json`);
    } catch (e) {
      await alert({
        message:
          e instanceof Error ? e.message : 'خطأ غير متوقع.',
      });
    } finally {
      setBusy(null);
    }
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
        throw new Error('حجم الملف يتجاوز 100 ميجابايت.');
      }
      const text = await file.text();
      const backup = parseBackupJson(text);
      const relation = compareBackupVersion(
        backup.appVersion,
        BACKUP_APP_VERSION,
      );
      // إصدار أحدث: رفض قطعي (النص 63).
      if (relation === 'newer') {
        await alert({
          message: `هذه النسخة من إصدار أحدث (v${backup.appVersion}). يُرجى تحديث التطبيق أولاً.`,
        });
        return;
      }
      setPendingBackup(backup);
      // إصدار أقدم: تحذير النص 62 داخل نافذة التأكيد، بقرار «متابعة/إلغاء».
      setPendingBackupOld(relation === 'older');
    } catch (err) {
      await alert({
        message:
          err instanceof Error
            ? err.message
            : 'ملف النسخة الاحتياطية غير صالح.',
      });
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
      downloadBackupJson(safety, preRestoreName);
      await alert({
        message:
          'تم حفظ نسخة أمان تلقائية من بياناتك الحالية قبل الاستعادة.',
      });

      await importBackup(pendingBackup);
      setPendingBackup(null);
      setPendingBackupOld(false);
      await alert({
        message:
          'تم استيراد البيانات بنجاح. سيُعاد تحميل التطبيق.',
      });
      window.location.reload();
    } catch (e) {
      await alert({
        message:
          e instanceof Error ? e.message : 'خطأ غير متوقع.',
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
      <div className="settings-section-title">
        {t('settings.section.general')}
      </div>

      <div className="settings-field">
        <label className="settings-field-label" htmlFor="gen-event-type">
          نوع الحركة الافتراضي
        </label>
        <div className="settings-field-hint">
          يُفتح عليه تبويب نافذة تسجيل الحركة.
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
              {o.label}
            </option>
          ))}
        </select>
      </div>

      <label className="settings-field-toggle">
        <div>
          <div className="settings-field-label">التصنيف إلزامي</div>
          <div className="settings-field-hint">
            سيُطلَب التصنيف في الإيرادات والمصروفات والمرتجعات.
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
          التصنيف الافتراضي لرسوم التحويل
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
          <option value="">— بدون —</option>
          {(expenseCategories ?? []).map((c) => (
            <option key={c.id} value={String(c.id)}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      <div className="settings-field">
        <label className="settings-field-label" htmlFor="gen-day">
          اليوم الأول من الأسبوع
        </label>
        <select
          id="gen-day"
          value={firstDayOfWeek ?? ''}
          onChange={(e) => handleFirstDay(Number(e.target.value))}
        >
          <option value="">— اختر —</option>
          {DAY_OPTIONS.map((o) => (
            <option key={o.value} value={String(o.value)}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      <div className="settings-field">
        <label className="settings-field-label" htmlFor="gen-theme">
          الوضع الليلي
        </label>
        <select
          id="gen-theme"
          value={themeMode}
          onChange={(e) => handleTheme(e.target.value as ThemeMode)}
        >
          {THEME_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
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

      <div className="settings-section-title">النسخ الاحتياطي</div>

      <div className="settings-field">
        <div className="settings-field-hint">
          صدِّر بياناتك كملف نسخة احتياطية، أو استورد نسخة
          موجودة. الاستيراد يستبدل كل البيانات الحالية.
          الملف يُحفَظ بلا تشفير، فاحتفظ به في مكان آمن.
        </div>
        <div className="settings-backup-actions">
          <button
            type="button"
            className="settings-backup-btn"
            onClick={handleExport}
            disabled={busy !== null}
          >
            {busy === 'export' ? '...' : 'تصدير نسخة'}
          </button>
          <button
            type="button"
            className="settings-backup-btn"
            onClick={handleImportClick}
            disabled={busy !== null}
          >
            {busy === 'import' ? '...' : 'استيراد نسخة'}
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

      {alertElement}
    </>
  );
}

/* ---------- Wallets ---------- */

function WalletsTab() {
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
      setError(e instanceof Error ? e.message : 'خطأ غير متوقع.');
    }
  };

  const handleArchiveToggle = async (w: Wallet) => {
    setError(null);
    try {
      if (w.isArchived) await unarchiveWallet(w.id);
      else await archiveWallet(w.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطأ غير متوقع.');
    }
  };

  return (
    <>
      <div className="settings-section-title">المحافظ</div>

      <StatusFilterRow value={statusFilter} onChange={setStatusFilter} />

      {error !== null && <InlineWarning>{error}</InlineWarning>}

      {filtered.length === 0 ? (
        <div className="settings-empty">لا توجد محافظ في هذا التبويب.</div>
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
                      {w.isArchived ? 'مؤرشفة' : 'نشطة'} ·{' '}
                      {currency?.name ?? '—'}
                      {w.allowNegative ? ' · تسمح بالسالب' : ''}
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
                    {w.isArchived ? 'استرجاع' : 'أرشفة'}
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
        + إضافة محفظة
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
      setError(e instanceof Error ? e.message : 'خطأ غير متوقع.');
    }
  };

  const handleArchiveToggle = async (c: Currency) => {
    setError(null);
    try {
      if (c.isArchived) await unarchiveCurrency(c.id);
      else await archiveCurrency(c.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطأ غير متوقع.');
    }
  };

  return (
    <>
      <div className="settings-section-title">العملات</div>

      <StatusFilterRow value={statusFilter} onChange={setStatusFilter} />

      {error !== null && <InlineWarning>{error}</InlineWarning>}

      {filtered.length === 0 ? (
        <div className="settings-empty">لا توجد عملات في هذا التبويب.</div>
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
                    {c.code} · {c.decimalPlaces} خانات
                    {c.isPrimary ? ' · رئيسية' : ''}
                    {c.isArchived ? ' · مؤرشفة' : ''}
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
                  {c.isArchived ? 'استرجاع' : 'أرشفة'}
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
        + إضافة عملة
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
      setError(e instanceof Error ? e.message : 'خطأ غير متوقع.');
    }
  };

  const handleArchiveToggle = async (c: Category) => {
    setError(null);
    try {
      // النص 25: تصنيف الرسوم الافتراضي لا يُرشف قبل تحديد بديل.
      if (!c.isArchived && c.id === defaultFeeCategoryId) {
        setError(
          'هذا التصنيف معيَّن كتصنيف افتراضي لرسوم التحويل. اختر تصنيفاً بديلاً من الإعدادات قبل الأرشفة.',
        );
        return;
      }
      if (c.isArchived) await unarchiveCategory(c.id);
      else await archiveCategory(c.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'خطأ غير متوقع.');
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
          <div className="settings-empty">لا توجد عناصر في هذا القسم.</div>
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
                      <div className="settings-row-subtitle">مؤرشف</div>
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
                    {c.isArchived ? 'استرجاع' : 'أرشفة'}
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
      <div className="settings-section-title">التصنيفات</div>

      <StatusFilterRow value={statusFilter} onChange={setStatusFilter} />

      {error !== null && <InlineWarning>{error}</InlineWarning>}

      {renderSection('مصروف', 'EXPENSE')}
      {renderSection('إيراد', 'INCOME')}
      {renderSection('مشترك', 'BOTH')}

      <button
        type="button"
        className="settings-floating-add"
        onClick={openAdd}
      >
        + إضافة تصنيف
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
      <div className="settings-section-title">الأشخاص</div>
      {sorted.length === 0 ? (
        <div className="settings-empty">لا يوجد أشخاص في هذا التبويب.</div>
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
                  <div className="settings-row-subtitle">مؤرشف</div>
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
        + إضافة شخص
      </button>

      <PersonDialog
        open={dialogOpen}
        person={editing}
        onClose={closeDialog}
      />
    </>
  );
}